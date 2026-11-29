import { translateText } from "../shared/translator.js";
import { isCardDue } from "../shared/sm2.js";
import {
  ensureInitialized,
  getAllState,
  getSettings,
  saveCard,
  createDeck,
  getCachedTranslation,
  setCachedTranslation,
  getGithubConfig,
  saveGithubConfig,
  buildBackupPayload,
  restoreBackupPayload
} from "../shared/storage.js";
import { verifyGithubRepo, pushToGithubRepo, pullFromGithubRepo } from "../shared/github-sync.js";

const MENU_TRANSLATE_SELECTION = "envi-translate-selection";
const MENU_OPEN_DASHBOARD = "envi-open-dashboard";
let autoSyncTimer = null;
let isRestoringFromGithub = false;

async function runGithubPush(overrideConfig = null) {
  const cfg = overrideConfig || (await getGithubConfig());
  const payload = await buildBackupPayload();
  const res = await pushToGithubRepo(cfg, payload);
  await saveGithubConfig({
    lastSyncedAt: res.syncedAt,
    lastSyncDirection: "push",
    lastSyncError: ""
  });
  return res;
}

function scheduleAutoGithubSync() {
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(async () => {
    try {
      const cfg = await getGithubConfig();
      if (!cfg.autoSync || !cfg.token || !cfg.owner || !cfg.repo) return;
      await runGithubPush(cfg);
    } catch (err) {
      await saveGithubConfig({ lastSyncError: err?.message || "Lỗi auto-sync GitHub" });
    }
  }, 4000);
}

async function updateDueBadge() {
  try {
    const { cards } = await getAllState();
    const now = Date.now();
    const dueCount = cards.filter((c) => isCardDue(c, now)).length;
    await chrome.action.setBadgeBackgroundColor({ color: "#4F46E5" });
    await chrome.action.setBadgeText({ text: dueCount > 0 ? String(dueCount > 99 ? "99+" : dueCount) : "" });
  } catch {
    // ignore badge errors
  }
}

function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_TRANSLATE_SELECTION,
      title: "Dịch \"%s\" (En-Vi Lingua)",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: MENU_OPEN_DASHBOARD,
      title: "Mở Phòng Học (Flashcard / Match / Test)",
      contexts: ["page", "selection"]
    });
  });
}

async function openDashboardTab(hash = "") {
  const url = chrome.runtime.getURL(`src/dashboard/dashboard.html${hash ? `#${hash}` : ""}`);
  const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("src/dashboard/dashboard.html") + "*" });
  if (tabs.length > 0) {
    const target = tabs[0];
    await chrome.tabs.update(target.id, { active: true, url });
    if (target.windowId) {
      await chrome.windows.update(target.windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url });
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureInitialized(true);
  setupContextMenus();
  await updateDueBadge();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureInitialized(true);
  await updateDueBadge();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local") {
    if (changes.ev_cards) {
      updateDueBadge();
    }
    if (!isRestoringFromGithub && (changes.ev_cards || changes.ev_decks || changes.ev_stats)) {
      scheduleAutoGithubSync();
    }
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === MENU_OPEN_DASHBOARD) {
    await openDashboardTab();
    return;
  }
  if (info.menuItemId === MENU_TRANSLATE_SELECTION && info.selectionText && tab?.id) {
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: "TRANSLATE_FROM_CONTEXT_MENU",
        text: info.selectionText.trim()
      });
    } catch {
      // Content script unavailable on restricted pages (chrome://, Web Store, PDF)
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      switch (msg?.type) {
        case "TRANSLATE": {
          const text = (msg.text || "").trim();
          const direction = msg.direction || "auto";
          const cacheKey = `${direction}::${text.toLowerCase()}`;
          const cached = await getCachedTranslation(cacheKey);
          if (cached) {
            sendResponse({ ok: true, result: cached, cached: true });
            return;
          }
          const result = await translateText(text, { direction });
          await setCachedTranslation(cacheKey, result);
          sendResponse({ ok: true, result, cached: false });
          return;
        }
        case "SAVE_CARD": {
          const saved = await saveCard(msg.payload || {});
          await updateDueBadge();
          sendResponse({ ok: true, ...saved });
          return;
        }
        case "CREATE_DECK": {
          const deck = await createDeck(msg.payload || {});
          sendResponse({ ok: true, deck });
          return;
        }
        case "GET_STATE": {
          const state = await getAllState();
          sendResponse({ ok: true, state });
          return;
        }
        case "GET_SETTINGS": {
          const settings = await getSettings();
          sendResponse({ ok: true, settings });
          return;
        }
        case "REFRESH_BADGE": {
          await updateDueBadge();
          sendResponse({ ok: true });
          return;
        }
        case "OPEN_DASHBOARD": {
          await openDashboardTab(msg.hash || "");
          sendResponse({ ok: true });
          return;
        }
        case "GITHUB_VERIFY": {
          const info = await verifyGithubRepo(msg.config || (await getGithubConfig()));
          sendResponse({ ok: true, info });
          return;
        }
        case "GITHUB_PUSH": {
          const cfg = msg.config || (await getGithubConfig());
          if (msg.config) await saveGithubConfig(msg.config);
          const result = await runGithubPush(cfg);
          sendResponse({ ok: true, result });
          return;
        }
        case "GITHUB_PULL": {
          const cfg = msg.config || (await getGithubConfig());
          if (msg.config) await saveGithubConfig(msg.config);
          const mode = msg.mode === "replace" ? "replace" : "merge";
          const remotePayload = await pullFromGithubRepo(cfg);
          isRestoringFromGithub = true;
          try {
            const summary = await restoreBackupPayload(remotePayload, mode);
            await saveGithubConfig({
              lastSyncedAt: Date.now(),
              lastSyncDirection: "pull",
              lastSyncError: ""
            });
            await updateDueBadge();
            sendResponse({ ok: true, summary });
          } finally {
            isRestoringFromGithub = false;
          }
          return;
        }
        default:
          sendResponse({ ok: false, error: "Unknown message type" });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || "Unexpected error" });
    }
  })();

  return true; // keep message channel open for async sendResponse
});
