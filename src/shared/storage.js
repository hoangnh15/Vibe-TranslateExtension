import { createDefaultSrs, calculateNextReview, isCardDue, getCardMastery } from "./sm2.js";
import { STARTER_DECKS, STARTER_CARDS } from "./starter-data.js";

const STORAGE_KEYS = {
  DECKS: "ev_decks",
  CARDS: "ev_cards",
  SETTINGS: "ev_settings",
  STATS: "ev_stats",
  CACHE: "ev_translation_cache",
  GITHUB_CONFIG: "ev_github_config",
  INITIALIZED: "ev_initialized"
};

export const DEFAULT_GITHUB_CONFIG = {
  token: "",
  owner: "",
  repo: "",
  branch: "main",
  filePath: "en-vi-lingua-backup.json",
  autoSync: false,
  lastSyncedAt: null,
  lastSyncDirection: null,
  lastSyncError: ""
};

export const DEFAULT_SETTINGS = {
  autoSelectPopup: true,
  defaultDirection: "auto",
  defaultDeckId: "deck-default",
  dailyGoal: 20,
  autoPlayAudio: false,
  theme: "light",
  customTags: []
};

export const DEFAULT_STATS = {
  streak: 0,
  lastStudyDate: null,
  todayReviewed: 0,
  todayDate: null,
  totalReviewed: 0,
  bestMatchTimeMs: null,
  history: {}
};

// Fallback in-memory storage when running outside Chrome extension context (e.g. Node unit tests)
const memoryStore = {};

function getStorageArea() {
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    return chrome.storage.local;
  }
  return {
    async get(keys) {
      if (typeof keys === "string") {
        return { [keys]: memoryStore[keys] };
      }
      if (Array.isArray(keys)) {
        const res = {};
        for (const k of keys) res[k] = memoryStore[k];
        return res;
      }
      return { ...memoryStore };
    },
    async set(obj) {
      Object.assign(memoryStore, obj);
    }
  };
}

export function generateId(prefix = "id") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function normalizeTags(tags) {
  if (Array.isArray(tags)) {
    return Array.from(new Set(tags.map((t) => String(t).trim().toLowerCase().replace(/^#/, "")).filter(Boolean)));
  }
  if (typeof tags === "string") {
    return Array.from(
      new Set(
        tags
          .split(/[,;\s]+/)
          .map((t) => t.trim().toLowerCase().replace(/^#/, ""))
          .filter(Boolean)
      )
    );
  }
  return [];
}

/**
 * Initialize default storage & starter vocabulary pack on first launch.
 */
export async function ensureInitialized(withStarterPack = true) {
  const area = getStorageArea();
  const data = await area.get([
    STORAGE_KEYS.INITIALIZED,
    STORAGE_KEYS.DECKS,
    STORAGE_KEYS.CARDS,
    STORAGE_KEYS.SETTINGS,
    STORAGE_KEYS.STATS
  ]);

  if (data[STORAGE_KEYS.INITIALIZED]) {
    return;
  }

  const now = Date.now();
  const decks = withStarterPack
    ? STARTER_DECKS.map((d) => ({ ...d, createdAt: now }))
    : [{ ...STARTER_DECKS[0], createdAt: now }];

  const cards = withStarterPack
    ? STARTER_CARDS.map((c, idx) => ({
        id: generateId("card"),
        word: c.word,
        meaning: c.meaning,
        phonetic: c.phonetic || "",
        audioUrl: "",
        pos: c.pos || "",
        deckId: c.deckId || "deck-default",
        tags: normalizeTags(c.tags),
        examples: Array.isArray(c.examples) ? c.examples : [],
        notes: c.notes || "",
        sourceUrl: "",
        contextSentence: "",
        createdAt: now - idx * 1000,
        ...createDefaultSrs(now)
      }))
    : [];

  await area.set({
    [STORAGE_KEYS.INITIALIZED]: true,
    [STORAGE_KEYS.DECKS]: decks,
    [STORAGE_KEYS.CARDS]: cards,
    [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS },
    [STORAGE_KEYS.STATS]: { ...DEFAULT_STATS, todayDate: getLocalDateKey(now) }
  });
}

export async function getAllState() {
  await ensureInitialized();
  const area = getStorageArea();
  const data = await area.get([
    STORAGE_KEYS.DECKS,
    STORAGE_KEYS.CARDS,
    STORAGE_KEYS.SETTINGS,
    STORAGE_KEYS.STATS
  ]);

  return {
    decks: data[STORAGE_KEYS.DECKS] || [{ ...STARTER_DECKS[0], createdAt: Date.now() }],
    cards: data[STORAGE_KEYS.CARDS] || [],
    settings: { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEYS.SETTINGS] || {}) },
    stats: { ...DEFAULT_STATS, ...(data[STORAGE_KEYS.STATS] || {}) }
  };
}

export async function getSettings() {
  const { settings } = await getAllState();
  return settings;
}

export async function saveSettings(patch) {
  const area = getStorageArea();
  const current = await getSettings();
  const next = { ...current, ...patch };
  await area.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

export async function getDecks() {
  const { decks } = await getAllState();
  return decks;
}

export async function createDeck({ name, color = "#4F46E5", description = "" }) {
  const cleanName = (name || "").trim();
  if (!cleanName) throw new Error("Tên bộ từ vựng không được để trống.");
  const { decks } = await getAllState();
  const deck = {
    id: generateId("deck"),
    name: cleanName,
    color,
    description: description.trim(),
    createdAt: Date.now()
  };
  const next = [...decks, deck];
  await getStorageArea().set({ [STORAGE_KEYS.DECKS]: next });
  return deck;
}

export async function updateDeck(deckId, patch) {
  const { decks } = await getAllState();
  const next = decks.map((d) => (d.id === deckId ? { ...d, ...patch } : d));
  await getStorageArea().set({ [STORAGE_KEYS.DECKS]: next });
  return next.find((d) => d.id === deckId);
}

export async function deleteDeck(deckId) {
  if (deckId === "deck-default") {
    throw new Error("Không thể xoá bộ từ Mặc định.");
  }
  const { decks, cards } = await getAllState();
  const nextDecks = decks.filter((d) => d.id !== deckId);
  // Move cards from deleted deck back to default deck
  const nextCards = cards.map((c) => (c.deckId === deckId ? { ...c, deckId: "deck-default" } : c));
  await getStorageArea().set({
    [STORAGE_KEYS.DECKS]: nextDecks,
    [STORAGE_KEYS.CARDS]: nextCards
  });
}

export async function getCards() {
  const { cards } = await getAllState();
  return cards;
}

export async function saveCard(input) {
  const word = (input.word || "").trim();
  const meaning = (input.meaning || "").trim();
  if (!word || !meaning) {
    throw new Error("Từ vựng và nghĩa tiếng Việt không được để trống.");
  }

  const { cards, settings } = await getAllState();
  const deckId = input.deckId || settings.defaultDeckId || "deck-default";
  const now = Date.now();
  const normalizedWord = word.toLowerCase();

  const existingIdx = cards.findIndex(
    (c) => c.word.trim().toLowerCase() === normalizedWord && c.deckId === deckId
  );

  if (existingIdx >= 0 && !input.allowDuplicate) {
    const existing = cards[existingIdx];
    const updated = {
      ...existing,
      meaning,
      phonetic: input.phonetic || existing.phonetic || "",
      audioUrl: input.audioUrl || existing.audioUrl || "",
      pos: input.pos || existing.pos || "",
      tags: Array.from(new Set([...(existing.tags || []), ...normalizeTags(input.tags)])),
      examples: input.examples?.length ? input.examples : existing.examples || [],
      notes: input.notes !== undefined ? input.notes : existing.notes || "",
      sourceUrl: input.sourceUrl || existing.sourceUrl || "",
      contextSentence: input.contextSentence || existing.contextSentence || ""
    };
    const nextCards = [...cards];
    nextCards[existingIdx] = updated;
    await getStorageArea().set({ [STORAGE_KEYS.CARDS]: nextCards });
    return { card: updated, isUpdate: true };
  }

  const card = {
    id: generateId("card"),
    word,
    meaning,
    phonetic: (input.phonetic || "").trim(),
    audioUrl: (input.audioUrl || "").trim(),
    pos: (input.pos || "").trim(),
    deckId,
    tags: normalizeTags(input.tags),
    examples: Array.isArray(input.examples) ? input.examples.slice(0, 4) : [],
    notes: (input.notes || "").trim(),
    sourceUrl: (input.sourceUrl || "").trim(),
    contextSentence: (input.contextSentence || "").trim(),
    createdAt: now,
    ...createDefaultSrs(now)
  };

  const nextCards = [card, ...cards];
  await getStorageArea().set({ [STORAGE_KEYS.CARDS]: nextCards });
  return { card, isUpdate: false };
}

export async function updateCard(cardId, patch) {
  const { cards } = await getAllState();
  const nextPatch = { ...patch };
  if (patch.tags !== undefined) {
    nextPatch.tags = normalizeTags(patch.tags);
  }
  let updated = null;
  const nextCards = cards.map((c) => {
    if (c.id === cardId) {
      updated = { ...c, ...nextPatch };
      return updated;
    }
    return c;
  });
  await getStorageArea().set({ [STORAGE_KEYS.CARDS]: nextCards });
  return updated;
}

export async function deleteCard(cardId) {
  const { cards } = await getAllState();
  const nextCards = cards.filter((c) => c.id !== cardId);
  await getStorageArea().set({ [STORAGE_KEYS.CARDS]: nextCards });
}

/**
 * Record a spaced-repetition review for a card and update daily streak/stats.
 */
export async function recordCardReview(cardId, rating, now = Date.now()) {
  const { cards, stats } = await getAllState();
  const idx = cards.findIndex((c) => c.id === cardId);
  if (idx < 0) return null;

  const current = cards[idx];
  const nextSrs = calculateNextReview(current, rating, now);
  const updatedCard = { ...current, ...nextSrs };

  const nextCards = [...cards];
  nextCards[idx] = updatedCard;

  const todayKey = getLocalDateKey(now);
  const yesterdayKey = getLocalDateKey(now - 24 * 60 * 60 * 1000);

  let streak = stats.streak || 0;
  if (stats.lastStudyDate === todayKey) {
    // keep streak
  } else if (stats.lastStudyDate === yesterdayKey) {
    streak += 1;
  } else {
    streak = 1;
  }

  const todayReviewed = stats.todayDate === todayKey ? (stats.todayReviewed || 0) + 1 : 1;
  const history = { ...(stats.history || {}) };
  history[todayKey] = (history[todayKey] || 0) + 1;

  const nextStats = {
    ...stats,
    streak,
    lastStudyDate: todayKey,
    todayDate: todayKey,
    todayReviewed,
    totalReviewed: (stats.totalReviewed || 0) + 1,
    history
  };

  await getStorageArea().set({
    [STORAGE_KEYS.CARDS]: nextCards,
    [STORAGE_KEYS.STATS]: nextStats
  });

  return { card: updatedCard, stats: nextStats };
}

export async function recordMatchBestTime(elapsedMs) {
  const { stats } = await getAllState();
  const prev = stats.bestMatchTimeMs;
  if (!prev || elapsedMs < prev) {
    const nextStats = { ...stats, bestMatchTimeMs: elapsedMs };
    await getStorageArea().set({ [STORAGE_KEYS.STATS]: nextStats });
    return nextStats;
  }
  return stats;
}

/**
 * Filter cards by deck, tag, mastery, POS, due status, and search query.
 */
export function filterCards(cards, filters = {}) {
  const {
    deckId = "all",
    tag = "all",
    mastery = "all",
    pos = "all",
    dueOnly = false,
    query = "",
    now = Date.now()
  } = filters;

  const q = query.trim().toLowerCase();

  return (cards || []).filter((c) => {
    if (deckId !== "all" && c.deckId !== deckId) return false;
    if (tag !== "all" && !(c.tags || []).includes(tag)) return false;
    if (mastery !== "all" && getCardMastery(c) !== mastery) return false;
    if (pos !== "all" && (c.pos || "").toLowerCase() !== pos.toLowerCase()) return false;
    if (dueOnly && !isCardDue(c, now)) return false;
    if (q) {
      const haystack = `${c.word} ${c.meaning} ${(c.tags || []).join(" ")} ${c.notes || ""}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export async function loadStarterPack() {
  const { decks, cards } = await getAllState();
  const now = Date.now();
  const deckMap = new Map(decks.map((d) => [d.id, d]));

  for (const sd of STARTER_DECKS) {
    if (!deckMap.has(sd.id)) {
      deckMap.set(sd.id, { ...sd, createdAt: now });
    }
  }

  const existingWords = new Set(cards.map((c) => c.word.trim().toLowerCase()));
  const addedCards = [];
  for (const sc of STARTER_CARDS) {
    if (!existingWords.has(sc.word.trim().toLowerCase())) {
      addedCards.push({
        id: generateId("card"),
        word: sc.word,
        meaning: sc.meaning,
        phonetic: sc.phonetic || "",
        audioUrl: "",
        pos: sc.pos || "",
        deckId: sc.deckId || "deck-default",
        tags: normalizeTags(sc.tags),
        examples: sc.examples || [],
        notes: sc.notes || "",
        sourceUrl: "",
        contextSentence: "",
        createdAt: now,
        ...createDefaultSrs(now)
      });
    }
  }

  await getStorageArea().set({
    [STORAGE_KEYS.DECKS]: Array.from(deckMap.values()),
    [STORAGE_KEYS.CARDS]: [...addedCards, ...cards]
  });

  return addedCards.length;
}

function normalizeCardRecord(item, validDeckIds, now = Date.now()) {
  const word = String(item?.word || "").trim();
  const meaning = String(item?.meaning || "").trim();
  if (!word || !meaning) return null;
  const deckId = validDeckIds.has(item.deckId) ? item.deckId : "deck-default";
  return {
    id: item.id || generateId("card"),
    word,
    meaning,
    phonetic: item.phonetic || "",
    audioUrl: item.audioUrl || "",
    pos: item.pos || "",
    deckId,
    tags: normalizeTags(item.tags),
    examples: Array.isArray(item.examples) ? item.examples : [],
    notes: item.notes || "",
    sourceUrl: item.sourceUrl || "",
    contextSentence: item.contextSentence || "",
    createdAt: item.createdAt || now,
    repetitions: Number.isFinite(item.repetitions) ? item.repetitions : 0,
    interval: Number.isFinite(item.interval) ? item.interval : 0,
    easeFactor: Number.isFinite(item.easeFactor) ? item.easeFactor : 2.5,
    lapses: Number.isFinite(item.lapses) ? item.lapses : 0,
    nextReviewAt: item.nextReviewAt || now,
    lastReviewedAt: item.lastReviewedAt || null
  };
}

export async function buildBackupPayload() {
  const { decks, cards, stats, settings } = await getAllState();
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    decks,
    cards,
    stats,
    settings
  };
}

export async function exportVocabularyJson() {
  const payload = await buildBackupPayload();
  return JSON.stringify(payload, null, 2);
}

/**
 * Restore or merge a backup payload (used for both JSON file import and GitHub Private Repo pull).
 * @param {string|object} jsonOrObj
 * @param {'merge'|'replace'} [mode]
 */
export async function restoreBackupPayload(jsonOrObj, mode = "merge") {
  const parsed = typeof jsonOrObj === "string" ? JSON.parse(jsonOrObj) : jsonOrObj;
  if (!parsed || !Array.isArray(parsed.cards)) {
    throw new Error("Dữ liệu sao lưu không hợp lệ (thiếu danh sách 'cards').");
  }

  const state = await getAllState();
  const now = Date.now();

  if (mode === "replace") {
    const rawDecks = Array.isArray(parsed.decks) && parsed.decks.length > 0 ? parsed.decks : [STARTER_DECKS[0]];
    const nextDecks = rawDecks
      .filter((d) => d?.id && d?.name)
      .map((d) => ({
        id: d.id,
        name: String(d.name).trim(),
        color: d.color || "#4F46E5",
        description: d.description || "",
        createdAt: d.createdAt || now
      }));
    if (!nextDecks.some((d) => d.id === "deck-default")) {
      nextDecks.unshift({ ...STARTER_DECKS[0], createdAt: now });
    }
    const validDeckIds = new Set(nextDecks.map((d) => d.id));
    const nextCards = parsed.cards.map((c) => normalizeCardRecord(c, validDeckIds, now)).filter(Boolean);
    const nextStats = parsed.stats ? { ...DEFAULT_STATS, ...parsed.stats } : state.stats;
    const nextSettings = parsed.settings ? { ...DEFAULT_SETTINGS, ...parsed.settings } : state.settings;

    await getStorageArea().set({
      [STORAGE_KEYS.DECKS]: nextDecks,
      [STORAGE_KEYS.CARDS]: nextCards,
      [STORAGE_KEYS.STATS]: nextStats,
      [STORAGE_KEYS.SETTINGS]: nextSettings
    });
    return { added: nextCards.length, updated: 0, total: nextCards.length };
  }

  // Smart Merge
  const deckMap = new Map(state.decks.map((d) => [d.id, d]));
  if (Array.isArray(parsed.decks)) {
    for (const d of parsed.decks) {
      if (d?.id && d?.name && !deckMap.has(d.id)) {
        deckMap.set(d.id, {
          id: d.id,
          name: String(d.name).trim(),
          color: d.color || "#4F46E5",
          description: d.description || "",
          createdAt: d.createdAt || now
        });
      }
    }
  }

  const validDeckIds = new Set(deckMap.keys());
  const cardByKey = new Map();
  for (const c of state.cards) {
    cardByKey.set(`${c.word.trim().toLowerCase()}::${c.deckId}`, c);
  }

  let added = 0;
  let updated = 0;

  for (const rawItem of parsed.cards) {
    const incoming = normalizeCardRecord(rawItem, validDeckIds, now);
    if (!incoming) continue;
    const key = `${incoming.word.toLowerCase()}::${incoming.deckId}`;
    const existing = cardByKey.get(key);

    if (!existing) {
      cardByKey.set(key, incoming);
      added++;
    } else {
      const existingRev = existing.lastReviewedAt || 0;
      const incomingRev = incoming.lastReviewedAt || 0;
      const mergedTags = Array.from(new Set([...(existing.tags || []), ...(incoming.tags || [])]));
      if (incomingRev > existingRev) {
        cardByKey.set(key, {
          ...existing,
          ...incoming,
          id: existing.id,
          tags: mergedTags
        });
        updated++;
      } else if (mergedTags.length > (existing.tags || []).length) {
        cardByKey.set(key, { ...existing, tags: mergedTags });
      }
    }
  }

  // Merge stats
  let nextStats = { ...state.stats };
  if (parsed.stats) {
    const remoteStats = parsed.stats;
    const mergedHistory = { ...(state.stats.history || {}) };
    for (const [dayKey, count] of Object.entries(remoteStats.history || {})) {
      mergedHistory[dayKey] = Math.max(mergedHistory[dayKey] || 0, Number(count) || 0);
    }
    const localBest = state.stats.bestMatchTimeMs;
    const remoteBest = remoteStats.bestMatchTimeMs;
    const bestMatchTimeMs =
      localBest && remoteBest ? Math.min(localBest, remoteBest) : localBest || remoteBest || null;

    nextStats = {
      ...state.stats,
      streak: Math.max(state.stats.streak || 0, remoteStats.streak || 0),
      totalReviewed: Math.max(state.stats.totalReviewed || 0, remoteStats.totalReviewed || 0),
      bestMatchTimeMs,
      history: mergedHistory
    };
  }

  const nextCards = Array.from(cardByKey.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  await getStorageArea().set({
    [STORAGE_KEYS.DECKS]: Array.from(deckMap.values()),
    [STORAGE_KEYS.CARDS]: nextCards,
    [STORAGE_KEYS.STATS]: nextStats
  });

  return { added, updated, total: nextCards.length };
}

export async function importVocabularyJson(jsonText) {
  const res = await restoreBackupPayload(jsonText, "merge");
  return res.added;
}

export async function getGithubConfig() {
  const area = getStorageArea();
  const data = await area.get(STORAGE_KEYS.GITHUB_CONFIG);
  return { ...DEFAULT_GITHUB_CONFIG, ...(data[STORAGE_KEYS.GITHUB_CONFIG] || {}) };
}

export async function saveGithubConfig(patch) {
  const area = getStorageArea();
  const current = await getGithubConfig();
  const next = { ...current, ...patch };
  await area.set({ [STORAGE_KEYS.GITHUB_CONFIG]: next });
  return next;
}

/**
 * Tag & Batch Management Helpers
 */
export function getAllTagsWithCounts(cards = [], customTags = []) {
  const counts = new Map();
  for (const t of normalizeTags(customTags)) {
    counts.set(t, 0);
  }
  for (const c of cards) {
    for (const t of c.tags || []) {
      const clean = String(t).trim().toLowerCase();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export async function addCustomTag(rawTag) {
  const [tag] = normalizeTags(rawTag);
  if (!tag) throw new Error("Tên nhãn không hợp lệ.");
  const settings = await getSettings();
  const customTags = Array.from(new Set([...(settings.customTags || []), tag]));
  await saveSettings({ customTags });
  return tag;
}

export async function renameTagEverywhere(oldRawTag, newRawTag) {
  const [oldTag] = normalizeTags(oldRawTag);
  const [newTag] = normalizeTags(newRawTag);
  if (!oldTag || !newTag) throw new Error("Tên nhãn không hợp lệ.");
  const { cards, settings } = await getAllState();

  let changedCount = 0;
  const nextCards = cards.map((c) => {
    const tags = c.tags || [];
    if (!tags.includes(oldTag)) return c;
    changedCount++;
    const nextTags = Array.from(new Set(tags.map((t) => (t === oldTag ? newTag : t))));
    return { ...c, tags: nextTags };
  });

  const nextCustomTags = Array.from(
    new Set((settings.customTags || []).map((t) => (t === oldTag ? newTag : t)))
  );

  await getStorageArea().set({
    [STORAGE_KEYS.CARDS]: nextCards,
    [STORAGE_KEYS.SETTINGS]: { ...settings, customTags: nextCustomTags }
  });

  return changedCount;
}

export async function deleteTagEverywhere(rawTag) {
  const [target] = normalizeTags(rawTag);
  if (!target) return 0;
  const { cards, settings } = await getAllState();

  let changedCount = 0;
  const nextCards = cards.map((c) => {
    const tags = c.tags || [];
    if (!tags.includes(target)) return c;
    changedCount++;
    return { ...c, tags: tags.filter((t) => t !== target) };
  });

  const nextCustomTags = (settings.customTags || []).filter((t) => t !== target);

  await getStorageArea().set({
    [STORAGE_KEYS.CARDS]: nextCards,
    [STORAGE_KEYS.SETTINGS]: { ...settings, customTags: nextCustomTags }
  });

  return changedCount;
}

export async function batchUpdateCards(cardIds, action = {}) {
  const idSet = new Set(cardIds || []);
  if (idSet.size === 0) return 0;

  const { cards } = await getAllState();
  let nextCards;

  if (action.deleteCards) {
    nextCards = cards.filter((c) => !idSet.has(c.id));
  } else {
    const [addTag] = action.addTag ? normalizeTags(action.addTag) : [];
    const [removeTag] = action.removeTag ? normalizeTags(action.removeTag) : [];
    nextCards = cards.map((c) => {
      if (!idSet.has(c.id)) return c;
      let next = { ...c };
      if (action.moveDeckId) next.deckId = action.moveDeckId;
      if (addTag) next.tags = Array.from(new Set([...(next.tags || []), addTag]));
      if (removeTag) next.tags = (next.tags || []).filter((t) => t !== removeTag);
      return next;
    });
  }

  await getStorageArea().set({ [STORAGE_KEYS.CARDS]: nextCards });
  return idSet.size;
}

/**
 * Bulk import parsed spreadsheet rows (Excel/CSV) into decks and cards.
 */
export async function importSpreadsheetItems(items, options = {}) {
  const {
    targetMode = "by-column", // 'by-column' | 'existing-deck' | 'new-deck'
    targetDeckId = "deck-default",
    newDeckName = "",
    newDeckColor = "#4F46E5",
    defaultTags = ""
  } = options;

  const { decks, cards } = await getAllState();
  const now = Date.now();
  const nextDecks = [...decks];
  const deckByName = new Map(nextDecks.map((d) => [d.name.trim().toLowerCase(), d]));

  let fixedDeckId = targetDeckId || "deck-default";
  let createdDecks = 0;

  if (targetMode === "new-deck") {
    const cleanNewName = newDeckName.trim();
    if (!cleanNewName) throw new Error("Vui lòng nhập tên bộ từ mới.");
    const existing = deckByName.get(cleanNewName.toLowerCase());
    if (existing) {
      fixedDeckId = existing.id;
    } else {
      const created = {
        id: generateId("deck"),
        name: cleanNewName,
        color: newDeckColor || "#4F46E5",
        description: "Nhập từ Excel/CSV",
        createdAt: now
      };
      nextDecks.push(created);
      deckByName.set(cleanNewName.toLowerCase(), created);
      fixedDeckId = created.id;
      createdDecks++;
    }
  }

  const cardByKey = new Map(cards.map((c) => [`${c.word.trim().toLowerCase()}::${c.deckId}`, c]));
  const extraTags = normalizeTags(defaultTags);
  let added = 0;
  let updated = 0;

  for (const item of items || []) {
    const word = String(item?.word || "").trim();
    const meaning = String(item?.meaning || "").trim();
    if (!word || !meaning) continue;

    let deckId = fixedDeckId;
    if (targetMode === "by-column" && item.deckName) {
      const dn = item.deckName.trim();
      const found = deckByName.get(dn.toLowerCase());
      if (found) {
        deckId = found.id;
      } else {
        const newDeck = {
          id: generateId("deck"),
          name: dn,
          color: "#0EA5E9",
          description: "Tạo tự động từ Excel/CSV",
          createdAt: now
        };
        nextDecks.push(newDeck);
        deckByName.set(dn.toLowerCase(), newDeck);
        deckId = newDeck.id;
        createdDecks++;
      }
    }

    const key = `${word.toLowerCase()}::${deckId}`;
    const existing = cardByKey.get(key);
    const mergedTags = Array.from(new Set([...(item.tags || []), ...extraTags]));

    if (existing) {
      cardByKey.set(key, {
        ...existing,
        meaning: meaning || existing.meaning,
        phonetic: item.phonetic || existing.phonetic || "",
        pos: item.pos || existing.pos || "",
        tags: Array.from(new Set([...(existing.tags || []), ...mergedTags])),
        examples: item.examples?.length ? item.examples : existing.examples || [],
        notes: item.notes || existing.notes || ""
      });
      updated++;
    } else {
      const createdCard = {
        id: generateId("card"),
        word,
        meaning,
        phonetic: item.phonetic || "",
        audioUrl: "",
        pos: item.pos || "",
        deckId,
        tags: mergedTags,
        examples: Array.isArray(item.examples) ? item.examples : [],
        notes: item.notes || "",
        sourceUrl: "",
        contextSentence: "",
        createdAt: now - added,
        ...createDefaultSrs(now)
      };
      cardByKey.set(key, createdCard);
      added++;
    }
  }

  const nextCards = Array.from(cardByKey.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  await getStorageArea().set({
    [STORAGE_KEYS.DECKS]: nextDecks,
    [STORAGE_KEYS.CARDS]: nextCards
  });

  return { added, updated, createdDecks, finalDeckId: fixedDeckId };
}

/**
 * Translation cache helpers (max 150 items)
 */
export async function getCachedTranslation(cacheKey) {
  const area = getStorageArea();
  const data = await area.get(STORAGE_KEYS.CACHE);
  const cache = data[STORAGE_KEYS.CACHE] || {};
  return cache[cacheKey] || null;
}

export async function setCachedTranslation(cacheKey, value) {
  const area = getStorageArea();
  const data = await area.get(STORAGE_KEYS.CACHE);
  const cache = data[STORAGE_KEYS.CACHE] || {};
  cache[cacheKey] = value;

  const keys = Object.keys(cache);
  if (keys.length > 150) {
    keys
      .sort((a, b) => (cache[a].fetchedAt || 0) - (cache[b].fetchedAt || 0))
      .slice(0, keys.length - 150)
      .forEach((k) => delete cache[k]);
  }

  await area.set({ [STORAGE_KEYS.CACHE]: cache });
}
