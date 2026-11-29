import test from "node:test";
import assert from "node:assert/strict";

import {
  RATINGS,
  DAY_MS,
  TEN_MIN_MS,
  createDefaultSrs,
  calculateNextReview,
  previewIntervals,
  isCardDue,
  getCardMastery
} from "../src/shared/sm2.js";

import {
  detectLanguage,
  resolveLangPair,
  isSingleEnglishWord,
  parseGoogleTranslateResponse,
  parseDictionaryApiResponse,
  translateText
} from "../src/shared/translator.js";

import {
  ensureInitialized,
  getAllState,
  createDeck,
  deleteDeck,
  saveCard,
  recordCardReview,
  filterCards,
  exportVocabularyJson,
  importVocabularyJson,
  buildBackupPayload,
  restoreBackupPayload,
  getAllTagsWithCounts,
  addCustomTag,
  renameTagEverywhere,
  deleteTagEverywhere,
  batchUpdateCards,
  importSpreadsheetItems
} from "../src/shared/storage.js";

import {
  buildCsvTemplate,
  parseCsvRows,
  buildXlsxTemplateBytes,
  parseXlsxRows,
  mapRowsToVocabulary
} from "../src/shared/spreadsheet.js";

import {
  encodeBase64Utf8,
  decodeBase64Utf8,
  verifyGithubRepo,
  pushToGithubRepo,
  pullFromGithubRepo
} from "../src/shared/github-sync.js";

import {
  buildMatchRound,
  generateQuizQuestions,
  isTypedAnswerCorrect
} from "../src/shared/study-helpers.js";

test("SM-2: progression, again reset, ease factor floor, mastery", () => {
  const t0 = 1_700_000_000_000;
  let card = createDefaultSrs(t0);
  assert.equal(getCardMastery(card), "new");
  assert.equal(isCardDue(card, t0), true);

  // First Good -> 1 day
  card = calculateNextReview(card, RATINGS.GOOD, t0);
  assert.equal(card.repetitions, 1);
  assert.equal(card.interval, 1);
  assert.equal(card.nextReviewAt, t0 + DAY_MS);
  assert.equal(getCardMastery(card), "learning");
  assert.equal(isCardDue(card, t0 + 1000), false);
  assert.equal(isCardDue(card, t0 + DAY_MS), true);

  // Second Good -> 6 days
  const t1 = t0 + DAY_MS;
  card = calculateNextReview(card, RATINGS.GOOD, t1);
  assert.equal(card.repetitions, 2);
  assert.equal(card.interval, 6);

  // Third Easy -> >= 14 days -> mastered
  const t2 = t1 + 6 * DAY_MS;
  card = calculateNextReview(card, RATINGS.EASY, t2);
  assert.equal(card.repetitions, 3);
  assert.ok(card.interval >= 14);
  assert.equal(getCardMastery(card), "mastered");

  // Again resets repetitions and schedules +10 minutes
  const t3 = t2 + card.interval * DAY_MS;
  card = calculateNextReview(card, RATINGS.AGAIN, t3);
  assert.equal(card.repetitions, 0);
  assert.equal(card.interval, 0);
  assert.equal(card.lapses, 1);
  assert.equal(card.nextReviewAt, t3 + TEN_MIN_MS);

  // Preview returns 4 interval labels
  const labels = previewIntervals(card, t3);
  assert.equal(labels[RATINGS.AGAIN], "10 phút");
  assert.equal(labels[RATINGS.GOOD], "1 ngày");
});

test("Translator: language detection, parsing, and fallback pipeline", async () => {
  assert.equal(detectLanguage("resilient"), "en");
  assert.equal(detectLanguage("kiên cường"), "vi");
  assert.equal(detectLanguage("xin chao cac ban"), "vi");

  assert.deepEqual(resolveLangPair("kiên cường", "auto"), { sl: "vi", tl: "en" });
  assert.deepEqual(resolveLangPair("resilient", "auto"), { sl: "en", tl: "vi" });
  assert.deepEqual(resolveLangPair("resilient", "vi-en"), { sl: "vi", tl: "en" });

  assert.equal(isSingleEnglishWord("resilient"), true);
  assert.equal(isSingleEnglishWord("well-known"), true);
  assert.equal(isSingleEnglishWord("two words"), false);

  const gtxSample = [
    [["kiên cường", "resilient", null, null, 10]],
    [["tính từ", ["kiên cường", "bền bỉ"]]],
    "en"
  ];
  const parsedGtx = parseGoogleTranslateResponse(gtxSample);
  assert.equal(parsedGtx.translatedText, "kiên cường");
  assert.equal(parsedGtx.dictEntries[0].pos, "tính từ");

  const dictSample = [
    {
      word: "resilient",
      phonetic: "/rɪˈzɪl.jənt/",
      phonetics: [{ text: "/rɪˈzɪl.jənt/", audio: "//ssl.gstatic.com/dictionary/static/sounds/resilient-us.mp3" }],
      meanings: [
        {
          partOfSpeech: "adjective",
          synonyms: ["tough", "strong"],
          definitions: [
            {
              definition: "Able to withstand or recover quickly from difficult conditions.",
              example: "She is remarkably resilient."
            }
          ]
        }
      ]
    }
  ];
  const parsedDict = parseDictionaryApiResponse(dictSample);
  assert.equal(parsedDict.phonetic, "/rɪˈzɪl.jənt/");
  assert.equal(parsedDict.audioUrl, "https://ssl.gstatic.com/dictionary/static/sounds/resilient-us.mp3");
  assert.equal(parsedDict.examples[0].en, "She is remarkably resilient.");
  assert.deepEqual(parsedDict.synonyms, ["tough", "strong"]);

  // Mock fetchImpl testing full translateText with example translation + MyMemory fallback
  const mockFetch = async (url) => {
    if (url.includes("translate.googleapis.com")) {
      if (url.includes("remarkably")) {
        return {
          ok: true,
          json: async () => [[["Cô ấy kiên cường một cách đáng kinh ngạc."]], null, "en"]
        };
      }
      return { ok: true, json: async () => gtxSample };
    }
    if (url.includes("api.dictionaryapi.dev")) {
      return { ok: true, json: async () => dictSample };
    }
    throw new Error("Unexpected URL: " + url);
  };

  const fullResult = await translateText("resilient", { fetchImpl: mockFetch });
  assert.equal(fullResult.translatedText, "kiên cường");
  assert.equal(fullResult.phonetic, "/rɪˈzɪl.jənt/");
  assert.equal(fullResult.examples[0].vi, "Cô ấy kiên cường một cách đáng kinh ngạc.");

  // Fallback to MyMemory when Google fails
  const fallbackFetch = async (url) => {
    if (url.includes("translate.googleapis.com")) {
      return { ok: false, status: 429 };
    }
    if (url.includes("api.mymemory.translated.net")) {
      return {
        ok: true,
        json: async () => ({ responseData: { translatedText: "Xin chào thế giới" } })
      };
    }
    return { ok: false, status: 404 };
  };
  const sentenceResult = await translateText("Hello world from a full sentence.", { fetchImpl: fallbackFetch });
  assert.equal(sentenceResult.translatedText, "Xin chào thế giới");
  assert.equal(sentenceResult.isSentence, true);
});

test("Storage: decks, cards CRUD, SM-2 review streak, filter, export/import", async () => {
  await ensureInitialized(true);
  let state = await getAllState();
  assert.ok(state.decks.length >= 4);
  assert.ok(state.cards.length >= 10);

  const customDeck = await createDeck({ name: "TOEIC Test", color: "#123456" });
  const saved = await saveCard({
    word: "expedite",
    meaning: "xúc tiến, đẩy nhanh",
    phonetic: "/ˈek.spə.daɪt/",
    pos: "verb",
    deckId: customDeck.id,
    tags: "toeic, business"
  });
  assert.equal(saved.isUpdate, false);
  assert.deepEqual(saved.card.tags, ["toeic", "business"]);

  // Duplicate in same deck updates & merges tags instead of creating duplicate
  const updated = await saveCard({
    word: "Expedite",
    meaning: "đẩy nhanh tiến độ",
    deckId: customDeck.id,
    tags: ["urgent"]
  });
  assert.equal(updated.isUpdate, true);
  assert.deepEqual(updated.card.tags, ["toeic", "business", "urgent"]);

  // Review card updates stats & streak
  const reviewRes = await recordCardReview(saved.card.id, RATINGS.GOOD);
  assert.equal(reviewRes.stats.streak, 1);
  assert.equal(reviewRes.card.repetitions, 1);

  // Filter cards by tag & query
  state = await getAllState();
  const tagged = filterCards(state.cards, { tag: "urgent" });
  assert.equal(tagged.length, 1);
  assert.equal(tagged[0].word, "expedite");

  // Deleting custom deck moves card back to default deck
  await deleteDeck(customDeck.id);
  state = await getAllState();
  const movedCard = state.cards.find((c) => c.id === saved.card.id);
  assert.equal(movedCard.deckId, "deck-default");

  // Export & import JSON
  const exported = await exportVocabularyJson();
  const parsedExport = JSON.parse(exported);
  assert.ok(Array.isArray(parsedExport.cards));
  const importedCount = await importVocabularyJson(
    JSON.stringify({
      decks: [],
      cards: [{ word: "lucid", meaning: "rõ ràng, minh bạch", tags: ["ielts"] }]
    })
  );
  assert.equal(importedCount, 1);
});

test("Study helpers: Match Word & Quiz generation", async () => {
  const state = await getAllState();
  const round = buildMatchRound(state.cards, 5);
  assert.equal(round.pairs.length, 5);
  assert.equal(round.leftTiles.length, 5);
  assert.equal(round.rightTiles.length, 5);

  const questions = generateQuizQuestions(state.cards, state.cards, { mode: "mixed", count: 8 });
  assert.equal(questions.length, 8);
  const mcQuestions = questions.filter((q) => q.type === "mc-en-vi" || q.type === "mc-vi-en");
  for (const q of mcQuestions) {
    assert.equal(q.options.length, 4);
    assert.equal(q.options.filter((o) => o.isCorrect).length, 1);
  }

  assert.equal(isTypedAnswerCorrect("  Resilient ", "resilient"), true);
  assert.equal(isTypedAnswerCorrect("figure  out", "figure out"), true);
  assert.equal(isTypedAnswerCorrect("wrong", "resilient"), false);
});

test("GitHub Private Repo Sync: UTF-8 base64, verify, push, pull, smart merge & replace", async () => {
  const sampleText = "Kiên cường — từ vựng tiếng Việt 🇻🇳";
  const b64 = encodeBase64Utf8(sampleText);
  assert.equal(decodeBase64Utf8(b64), sampleText);

  const cfg = {
    token: "github_pat_test_123",
    owner: "testuser",
    repo: "en-vi-vocab-backup",
    branch: "main",
    filePath: "en-vi-lingua-backup.json"
  };

  // Simulated in-memory GitHub repo file store
  let remoteFile = null;
  const mockGithubFetch = async (url, init = {}) => {
    const method = (init.method || "GET").toUpperCase();
    if (url.endsWith("/repos/testuser/en-vi-vocab-backup")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ full_name: "testuser/en-vi-vocab-backup", private: true, default_branch: "main" })
      };
    }
    if (url.includes("/contents/en-vi-lingua-backup.json")) {
      if (method === "GET") {
        if (!remoteFile) return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
        return { ok: true, status: 200, json: async () => remoteFile };
      }
      if (method === "PUT") {
        const body = JSON.parse(init.body);
        remoteFile = { sha: "sha-abc-2", content: body.content };
        return {
          ok: true,
          status: 200,
          json: async () => ({ commit: { sha: "commit-123" }, content: { html_url: "https://github.com/..." } })
        };
      }
    }
    return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
  };

  const verify1 = await verifyGithubRepo(cfg, mockGithubFetch);
  assert.equal(verify1.isPrivate, true);
  assert.equal(verify1.fileExists, false);

  const payload = await buildBackupPayload();
  const pushRes = await pushToGithubRepo(cfg, payload, mockGithubFetch);
  assert.equal(pushRes.commitSha, "commit-123");

  const verify2 = await verifyGithubRepo(cfg, mockGithubFetch);
  assert.equal(verify2.fileExists, true);

  const pulled = await pullFromGithubRepo(cfg, mockGithubFetch);
  assert.equal(pulled.cards.length, payload.cards.length);

  // Simulate remote having a newer card & newer review timestamp
  pulled.cards.push({
    id: "card-remote-1",
    word: "serendipity",
    meaning: "sự tình cờ may mắn",
    deckId: "deck-default",
    tags: ["ielts"],
    repetitions: 2,
    interval: 6,
    lastReviewedAt: Date.now() + 50_000
  });
  const mergeRes = await restoreBackupPayload(pulled, "merge");
  assert.equal(mergeRes.added, 1);

  const replaceRes = await restoreBackupPayload(
    { decks: [{ id: "deck-default", name: "Mặc định" }], cards: [{ word: "onlyone", meaning: "duy nhất" }] },
    "replace"
  );
  assert.equal(replaceRes.total, 1);
});

test("Tags & Batch management: add, count, rename/merge, delete, batch move/tag/delete", async () => {
  const deckA = await createDeck({ name: "Deck A" });
  const c1 = (await saveCard({ word: "alpha", meaning: "an-pha", tags: ["oldtag"] })).card;
  const c2 = (await saveCard({ word: "beta", meaning: "bê-ta", tags: ["oldtag", "keep"] })).card;

  await addCustomTag("#pinned");
  let state = await getAllState();
  let tagMap = new Map(getAllTagsWithCounts(state.cards, state.settings.customTags).map((t) => [t.name, t.count]));
  assert.equal(tagMap.get("pinned"), 0);
  assert.equal(tagMap.get("oldtag"), 2);

  const renamedCount = await renameTagEverywhere("oldtag", "newtag");
  assert.equal(renamedCount, 2);

  state = await getAllState();
  tagMap = new Map(getAllTagsWithCounts(state.cards, state.settings.customTags).map((t) => [t.name, t.count]));
  assert.equal(tagMap.has("oldtag"), false);
  assert.equal(tagMap.get("newtag"), 2);

  await batchUpdateCards([c1.id, c2.id], { moveDeckId: deckA.id, addTag: "batchtag" });
  state = await getAllState();
  const updatedC1 = state.cards.find((c) => c.id === c1.id);
  assert.equal(updatedC1.deckId, deckA.id);
  assert.ok(updatedC1.tags.includes("batchtag"));

  const deletedTagCards = await deleteTagEverywhere("batchtag");
  assert.equal(deletedTagCards, 2);

  const delCount = await batchUpdateCards([c1.id], { deleteCards: true });
  assert.equal(delCount, 1);
});

test("Spreadsheet (Excel .xlsx & CSV): template round-trip, Vietnamese headers, bulk deck import", async () => {
  // 1. CSV template & semicolon-separated CSV with quotes
  const csvTemplate = buildCsvTemplate();
  assert.ok(csvTemplate.startsWith("\uFEFF"));
  const parsedCsv = parseCsvRows(csvTemplate);
  assert.equal(parsedCsv.length, 4); // 1 header + 3 samples

  const semiCsv = "Từ vựng;Nghĩa;Bộ từ;Nhãn\r\n\"meticulous\";\"tỉ mỉ, kỹ lưỡng\";\"Bộ Excel Test\";\"ielts, detail\"\r\n";
  const semiMapped = mapRowsToVocabulary(parseCsvRows(semiCsv));
  assert.equal(semiMapped.items.length, 1);
  assert.equal(semiMapped.items[0].word, "meticulous");
  assert.equal(semiMapped.items[0].deckName, "Bộ Excel Test");
  assert.deepEqual(semiMapped.items[0].tags, ["ielts", "detail"]);

  // 2. XLSX template round-trip
  const xlsxBytes = buildXlsxTemplateBytes();
  const xlsxRows = await parseXlsxRows(xlsxBytes.buffer);
  assert.equal(xlsxRows.length, 4);
  const xlsxMapped = mapRowsToVocabulary(xlsxRows);
  assert.equal(xlsxMapped.items.length, 3);
  assert.equal(xlsxMapped.items[0].word, "pragmatic");
  assert.equal(xlsxMapped.items[0].meaning, "thực tế, thực dụng");

  // 3. Bulk import by-column (auto creates deck) & new-deck
  const resByCol = await importSpreadsheetItems(semiMapped.items, {
    targetMode: "by-column",
    defaultTags: "excel-import"
  });
  assert.equal(resByCol.added, 1);
  assert.equal(resByCol.createdDecks, 1);

  const resNewDeck = await importSpreadsheetItems(xlsxMapped.items, {
    targetMode: "new-deck",
    newDeckName: "Bộ Từ Excel Mới"
  });
  assert.equal(resNewDeck.added, 3);
  assert.equal(resNewDeck.createdDecks, 1);
});
