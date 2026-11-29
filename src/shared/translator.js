/**
 * Translation & Dictionary Engine (En <-> Vi)
 * - Auto-detects Vietnamese vs English
 * - Uses Google Translate public endpoint (with MyMemory fallback)
 * - Enriches English words with Free Dictionary API (IPA, audio MP3, POS, examples, synonyms)
 * - Translates example sentences into Vietnamese
 */

const VI_DIACRITIC_REGEX = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const EN_SINGLE_WORD_REGEX = /^[a-zA-Z]+(?:['’-][a-zA-Z]+)*$/;

/**
 * Detect whether input text is Vietnamese ('vi') or English ('en').
 * @param {string} text
 * @returns {'vi' | 'en'}
 */
export function detectLanguage(text) {
  const clean = (text || "").trim();
  if (!clean) return "en";
  if (VI_DIACRITIC_REGEX.test(clean)) return "vi";

  // Check common unaccented Vietnamese words when multiple words exist
  const lowerWords = clean.toLowerCase().split(/\s+/);
  const viSignals = new Set(["khong", "nhung", "nguoi", "duoc", "cua", "nhieu", "viec", "biet", "tieng", "viet", "truong", "hoc", "chao", "cam", "xin"]);
  let hits = 0;
  for (const w of lowerWords) {
    if (viSignals.has(w)) hits++;
  }
  if (lowerWords.length >= 2 && hits >= 2) return "vi";

  return "en";
}

/**
 * Resolve source and target language from direction ('auto' | 'en-vi' | 'vi-en') and text.
 */
export function resolveLangPair(text, direction = "auto") {
  if (direction === "en-vi") return { sl: "en", tl: "vi" };
  if (direction === "vi-en") return { sl: "vi", tl: "en" };
  const detected = detectLanguage(text);
  return detected === "vi" ? { sl: "vi", tl: "en" } : { sl: "en", tl: "vi" };
}

/**
 * Determine whether text looks like a single word (eligible for dictionary lookup).
 */
export function isSingleEnglishWord(text) {
  const clean = (text || "").trim();
  return clean.length > 0 && clean.length <= 40 && EN_SINGLE_WORD_REGEX.test(clean);
}

/**
 * Parse Google Translate `translate_a/single` JSON payload.
 */
export function parseGoogleTranslateResponse(data) {
  if (!Array.isArray(data)) {
    throw new Error("Invalid Google Translate response");
  }

  let translatedText = "";
  if (Array.isArray(data[0])) {
    translatedText = data[0]
      .filter((seg) => Array.isArray(seg) && typeof seg[0] === "string")
      .map((seg) => seg[0])
      .join("");
  }

  // Bilingual dictionary entries (for single words / short phrases)
  const dictEntries = [];
  if (Array.isArray(data[1])) {
    for (const group of data[1]) {
      if (!Array.isArray(group)) continue;
      const pos = typeof group[0] === "string" ? group[0] : "";
      const terms = Array.isArray(group[1]) ? group[1].filter((t) => typeof t === "string") : [];
      if (terms.length > 0) {
        dictEntries.push({ pos, terms: terms.slice(0, 8) });
      }
    }
  }

  const detectedLang = typeof data[2] === "string" ? data[2] : null;

  return {
    translatedText: translatedText.trim(),
    dictEntries,
    detectedLang
  };
}

/**
 * Parse Free Dictionary API response into normalized phonetics, meanings, examples, synonyms.
 */
export function parseDictionaryApiResponse(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const entry = entries[0];

  let phonetic = entry.phonetic || "";
  let audioUrl = "";

  if (Array.isArray(entry.phonetics)) {
    for (const p of entry.phonetics) {
      if (!phonetic && p?.text) phonetic = p.text;
      if (!audioUrl && p?.audio) audioUrl = p.audio;
      // Prefer US or UK clear audio if multiple exist
      if (p?.audio && (p.audio.includes("-us.") || p.audio.includes("-uk."))) {
        audioUrl = p.audio;
        if (p.text) phonetic = p.text;
        if (p.audio.includes("-us.")) break;
      }
    }
  }

  if (audioUrl && audioUrl.startsWith("//")) {
    audioUrl = `https:${audioUrl}`;
  }

  const meanings = [];
  const examples = [];
  const synonyms = new Set();

  if (Array.isArray(entry.meanings)) {
    for (const m of entry.meanings) {
      const pos = m.partOfSpeech || "";
      const defs = [];
      if (Array.isArray(m.synonyms)) {
        m.synonyms.slice(0, 6).forEach((s) => synonyms.add(s));
      }
      if (Array.isArray(m.definitions)) {
        for (const d of m.definitions.slice(0, 3)) {
          if (d.definition) {
            defs.push({
              definition: d.definition,
              example: d.example || ""
            });
          }
          if (d.example && examples.length < 3) {
            examples.push({ en: d.example, vi: "" });
          }
          if (Array.isArray(d.synonyms)) {
            d.synonyms.slice(0, 4).forEach((s) => synonyms.add(s));
          }
        }
      }
      if (defs.length > 0) {
        meanings.push({ pos, definitions: defs });
      }
    }
  }

  return {
    word: entry.word || "",
    phonetic,
    audioUrl,
    meanings,
    examples,
    synonyms: Array.from(synonyms).slice(0, 8)
  };
}

async function fetchGoogleTranslate(text, sl, tl, fetchImpl = fetch) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&q=${encodeURIComponent(text)}`;
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error(`Google Translate HTTP ${res.status}`);
  }
  const data = await res.json();
  return parseGoogleTranslateResponse(data);
}

async function fetchMyMemoryTranslate(text, sl, tl, fetchImpl = fetch) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(sl)}|${encodeURIComponent(tl)}`;
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error(`MyMemory HTTP ${res.status}`);
  }
  const data = await res.json();
  const translatedText = data?.responseData?.translatedText || "";
  if (!translatedText) throw new Error("Empty MyMemory response");
  return {
    translatedText: translatedText.trim(),
    dictEntries: [],
    detectedLang: sl
  };
}

async function fetchDictionaryEntry(word, fetchImpl = fetch) {
  const clean = word.trim().toLowerCase().replace(/’/g, "'");
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`;
  const res = await fetchImpl(url);
  if (!res.ok) return null;
  const data = await res.json();
  return parseDictionaryApiResponse(data);
}

/**
 * Full translation pipeline:
 * 1. Resolves source/target languages
 * 2. Translates via Google GTX (or MyMemory fallback)
 * 3. For single English word (or single English translation result in Vi->En), looks up IPA, audio, definitions, examples, synonyms
 * 4. Translates up to 2 example sentences into Vietnamese
 */
export async function translateText(rawText, options = {}) {
  const text = (rawText || "").trim();
  if (!text) {
    throw new Error("Vui lòng nhập hoặc chọn nội dung cần dịch.");
  }

  const fetchImpl = options.fetchImpl || fetch;
  const direction = options.direction || "auto";
  const { sl, tl } = resolveLangPair(text, direction);

  let primary;
  try {
    primary = await fetchGoogleTranslate(text, sl, tl, fetchImpl);
  } catch (err) {
    primary = await fetchMyMemoryTranslate(text, sl, tl, fetchImpl);
  }

  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const isSentence = wordCount > 3 || /[.!?;\n]/.test(text);

  let dict = null;
  let englishLookupWord = null;

  if (sl === "en" && isSingleEnglishWord(text)) {
    englishLookupWord = text;
  } else if (sl === "vi" && isSingleEnglishWord(primary.translatedText)) {
    englishLookupWord = primary.translatedText;
  }

  if (englishLookupWord) {
    try {
      dict = await fetchDictionaryEntry(englishLookupWord, fetchImpl);
    } catch {
      dict = null;
    }
  }

  // Translate example sentences to Vietnamese for clear learning context
  const examples = dict?.examples ? [...dict.examples] : [];
  if (examples.length > 0) {
    await Promise.all(
      examples.slice(0, 2).map(async (ex) => {
        try {
          const exRes = await fetchGoogleTranslate(ex.en, "en", "vi", fetchImpl);
          ex.vi = exRes.translatedText;
        } catch {
          ex.vi = "";
        }
      })
    );
  }

  // Extract primary part of speech
  let pos = "";
  if (primary.dictEntries.length > 0) {
    pos = primary.dictEntries[0].pos;
  } else if (dict?.meanings?.length > 0) {
    pos = dict.meanings[0].pos;
  }

  return {
    sourceText: text,
    sourceLang: sl,
    targetLang: tl,
    translatedText: primary.translatedText,
    isSentence,
    pos,
    phonetic: dict?.phonetic || "",
    audioUrl: dict?.audioUrl || "",
    dictEntries: primary.dictEntries,
    meanings: dict?.meanings || [],
    examples,
    synonyms: dict?.synonyms || [],
    fetchedAt: Date.now()
  };
}
