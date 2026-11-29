import { getCardMastery, isCardDue } from "../shared/sm2.js";
import {
  getAllState,
  saveSettings,
  createDeck,
  updateDeck,
  deleteDeck,
  saveCard,
  updateCard,
  deleteCard,
  filterCards,
  loadStarterPack,
  exportVocabularyJson,
  importVocabularyJson,
  getLocalDateKey,
  getGithubConfig,
  saveGithubConfig,
  getAllTagsWithCounts,
  addCustomTag,
  renameTagEverywhere,
  deleteTagEverywhere,
  batchUpdateCards,
  normalizeTags,
  importSpreadsheetItems
} from "../shared/storage.js";
import {
  buildCsvTemplate,
  buildXlsxTemplateBytes,
  parseCsvRows,
  parseXlsxRows,
  mapRowsToVocabulary
} from "../shared/spreadsheet.js";
import { playPronunciation } from "../shared/tts.js";
import { createFlashcardController } from "./modes/flashcard.js";
import { createMatchController } from "./modes/match.js";
import { createTestController } from "./modes/test.js";

let appState = { decks: [], cards: [], settings: {}, stats: {} };
let activeTab = "overview";

// Vocab filters
const vocabFilters = {
  deckId: "all",
  tag: "all",
  mastery: "all",
  pos: "all",
  dueOnly: false,
  query: ""
};
const selectedCardIds = new Set();

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function openModal(html) {
  const backdrop = document.getElementById("modal-backdrop");
  const dialog = document.getElementById("modal-dialog");
  dialog.innerHTML = html;
  backdrop.classList.remove("hidden");
  return dialog;
}

function closeModal() {
  document.getElementById("modal-backdrop")?.classList.add("hidden");
}

document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
  if (e.target.id === "modal-backdrop") closeModal();
});

async function refreshState() {
  appState = await getAllState();
  updateSidebarStats();
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "REFRESH_BADGE" }, () => void chrome.runtime.lastError);
  }
}

function updateSidebarStats() {
  const now = Date.now();
  const dueCount = appState.cards.filter((c) => isCardDue(c, now)).length;
  const todayKey = getLocalDateKey(now);
  const todayReviewed = appState.stats?.todayDate === todayKey ? appState.stats.todayReviewed || 0 : 0;
  const dailyGoal = appState.settings?.dailyGoal || 20;

  const badgeEl = document.getElementById("nav-due-badge");
  const streakEl = document.getElementById("sidebar-streak");
  const goalEl = document.getElementById("sidebar-goal");

  if (badgeEl) badgeEl.textContent = String(dueCount);
  if (streakEl) streakEl.textContent = String(appState.stats?.streak || 0);
  if (goalEl) goalEl.textContent = `Hôm nay: ${todayReviewed} / ${dailyGoal} từ`;
}

// Mode controllers
const flashcardCtrl = createFlashcardController(document.getElementById("tab-flashcard"), {
  getState: () => appState,
  onStateUpdated: refreshState,
  showToast
});

const matchCtrl = createMatchController(document.getElementById("tab-match"), {
  getState: () => appState,
  onStateUpdated: refreshState
});

const testCtrl = createTestController(document.getElementById("tab-test"), {
  getState: () => appState,
  onStateUpdated: refreshState
});

function switchTab(tabName) {
  const validTabs = ["overview", "flashcard", "match", "test", "vocab", "settings"];
  if (!validTabs.includes(tabName)) tabName = "overview";

  // Clean up previous active controllers
  flashcardCtrl.destroy();
  matchCtrl.destroy();
  testCtrl.destroy();

  activeTab = tabName;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabName}`);
  });

  if (tabName === "overview") renderOverview();
  else if (tabName === "flashcard") flashcardCtrl.render();
  else if (tabName === "match") matchCtrl.render();
  else if (tabName === "test") testCtrl.render();
  else if (tabName === "vocab") renderVocabTab();
  else if (tabName === "settings") renderSettingsTab();
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    window.location.hash = btn.dataset.tab;
    switchTab(btn.dataset.tab);
  });
});

window.addEventListener("hashchange", () => {
  const h = window.location.hash.replace(/^#/, "");
  if (h && h !== activeTab) switchTab(h);
});

// ================= OVERVIEW TAB =================
function renderOverview() {
  const container = document.getElementById("tab-overview");
  const now = Date.now();
  const cards = appState.cards;
  const dueCount = cards.filter((c) => isCardDue(c, now)).length;
  const masteredCount = cards.filter((c) => getCardMastery(c) === "mastered").length;
  const learningCount = cards.filter((c) => getCardMastery(c) === "learning").length;
  const newCount = cards.filter((c) => getCardMastery(c) === "new").length;
  const total = cards.length;

  const todayKey = getLocalDateKey(now);
  const todayReviewed = appState.stats?.todayDate === todayKey ? appState.stats.todayReviewed || 0 : 0;
  const dailyGoal = appState.settings?.dailyGoal || 20;
  const goalPct = Math.min(100, Math.round((todayReviewed / dailyGoal) * 100));

  const pctNew = total ? Math.round((newCount / total) * 100) : 0;
  const pctLearn = total ? Math.round((learningCount / total) * 100) : 0;
  const pctMaster = total ? Math.round((masteredCount / total) * 100) : 0;

  const deckCardsHtml = appState.decks
    .map((d) => {
      const dCards = cards.filter((c) => c.deckId === d.id);
      const dDue = dCards.filter((c) => isCardDue(c, now)).length;
      return `
        <div class="action-tile" data-jump-deck="${esc(d.id)}">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="deck-dot" style="background:${esc(d.color || "#4f46e5")}"></span>
            <strong>${esc(d.name)}</strong>
          </div>
          <span>${dCards.length} từ • ${dDue} đến hạn</span>
        </div>`;
    })
    .join("");

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Tổng quan học tập</h1>
        <p class="page-sub">Theo dõi tiến độ ôn tập giãn cách (SM-2) và chọn chế độ luyện tập.</p>
      </div>
      <button class="btn btn-primary" id="ov-start-review">
        ${dueCount > 0 ? `Ôn ngay ${dueCount} từ đến hạn` : "Mở Flashcard"}
      </button>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Cần ôn hôm nay</div>
        <div class="kpi-val" style="color:#4f46e5;">${dueCount}</div>
        <div class="kpi-sub">Theo lịch giãn cách SM-2</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Từ đã thành thạo</div>
        <div class="kpi-val" style="color:#10b981;">${masteredCount}</div>
        <div class="kpi-sub">Trên tổng số ${total} từ</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Chuỗi ngày học</div>
        <div class="kpi-val" style="color:#f59e0b;">🔥 ${appState.stats?.streak || 0}</div>
        <div class="kpi-sub">Tổng lượt ôn: ${appState.stats?.totalReviewed || 0}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Kỷ lục Match Word</div>
        <div class="kpi-val">${
          appState.stats?.bestMatchTimeMs ? `${(appState.stats.bestMatchTimeMs / 1000).toFixed(1)}s` : "—"
        }</div>
        <div class="kpi-sub">Thời gian hoàn thành nhanh nhất</div>
      </div>
    </div>

    <div class="overview-grid">
      <div class="card">
        <h3 style="margin:0 0 6px;">Mục tiêu hôm nay</h3>
        <div style="display:flex;justify-content:space-between;font-size:13px;color:#475569;">
          <span>Đã ôn: <strong>${todayReviewed} / ${dailyGoal}</strong> từ</span>
          <span><strong>${goalPct}%</strong></span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${goalPct}%"></div>
        </div>

        <h3 style="margin:18px 0 6px;">Phân bố mức độ ghi nhớ</h3>
        <div class="mastery-bars">
          <div class="mastery-row">
            <span class="label">Mới (${newCount})</span>
            <div class="bar-wrap"><div class="bar" style="width:${pctNew}%;background:#0ea5e9;"></div></div>
            <span>${pctNew}%</span>
          </div>
          <div class="mastery-row">
            <span class="label">Đang học (${learningCount})</span>
            <div class="bar-wrap"><div class="bar" style="width:${pctLearn}%;background:#f59e0b;"></div></div>
            <span>${pctLearn}%</span>
          </div>
          <div class="mastery-row">
            <span class="label">Thành thạo (${masteredCount})</span>
            <div class="bar-wrap"><div class="bar" style="width:${pctMaster}%;background:#10b981;"></div></div>
            <span>${pctMaster}%</span>
          </div>
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 6px;">Luyện tập nhanh</h3>
        <div class="quick-actions">
          <button class="action-tile" data-go-tab="flashcard">
            <div>🗂️</div>
            <strong>Flashcard SM-2</strong>
            <span>Lật thẻ nhớ sâu</span>
          </button>
          <button class="action-tile" data-go-tab="match">
            <div>🧩</div>
            <strong>Match Word</strong>
            <span>Ghép từ tốc độ</span>
          </button>
          <button class="action-tile" data-go-tab="test">
            <div>📝</div>
            <strong>Kiểm tra (Test)</strong>
            <span>Trắc nghiệm &amp; Gõ từ</span>
          </button>
          <button class="action-tile" data-go-tab="vocab">
            <div>➕</div>
            <strong>Thêm từ mới</strong>
            <span>Quản lý bộ từ vựng</span>
          </button>
        </div>

        <h3 style="margin:18px 0 6px;">Bộ từ vựng của bạn</h3>
        <div class="quick-actions">${deckCardsHtml}</div>
      </div>
    </div>
  `;

  container.querySelector("#ov-start-review")?.addEventListener("click", () => switchTab("flashcard"));
  container.querySelectorAll("[data-go-tab]").forEach((el) => {
    el.addEventListener("click", () => switchTab(el.dataset.goTab));
  });
  container.querySelectorAll("[data-jump-deck]").forEach((el) => {
    el.addEventListener("click", () => {
      vocabFilters.deckId = el.dataset.jumpDeck;
      switchTab("vocab");
    });
  });
}

// ================= VOCABULARY & DECKS TAB =================
function formatDueLabel(card) {
  const now = Date.now();
  if (!card.nextReviewAt || card.nextReviewAt <= now) return "Đến hạn ngay";
  const diffHours = Math.round((card.nextReviewAt - now) / (1000 * 60 * 60));
  if (diffHours < 24) return `Còn ${Math.max(1, diffHours)} giờ`;
  const diffDays = Math.round(diffHours / 24);
  return `Sau ${diffDays} ngày`;
}

function renderVocabTab() {
  const container = document.getElementById("tab-vocab");
  const tagInfos = getAllTagsWithCounts(appState.cards, appState.settings?.customTags);
  const filtered = filterCards(appState.cards, vocabFilters);
  const now = Date.now();

  // Prune any selectedCardIds that no longer exist
  const validIds = new Set(appState.cards.map((c) => c.id));
  for (const id of Array.from(selectedCardIds)) {
    if (!validIds.has(id)) selectedCardIds.delete(id);
  }

  const deckStripHtml = [
    `<button class="deck-chip ${vocabFilters.deckId === "all" ? "active" : ""}" data-deck="all">
      Tất cả (${appState.cards.length})
    </button>`,
    ...appState.decks.map((d) => {
      const dCards = appState.cards.filter((c) => c.deckId === d.id);
      const dDue = dCards.filter((c) => isCardDue(c, now)).length;
      return `
        <button class="deck-chip ${vocabFilters.deckId === d.id ? "active" : ""}" data-deck="${esc(d.id)}" title="${esc(
        d.description || ""
      )}">
          <span class="deck-dot" style="background:${esc(d.color || "#4f46e5")}"></span>
          <span>${esc(d.name)} (${dCards.length}${dDue > 0 ? ` • ${dDue} hạn` : ""})</span>
        </button>`;
    })
  ].join("");

  const tagStripHtml =
    tagInfos.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:14px;">
          <span style="font-size:12px;font-weight:700;color:#64748b;">Nhãn:</span>
          <button type="button" class="deck-chip ${vocabFilters.tag === "all" ? "active" : ""}" style="padding:4px 10px;font-size:12px;" data-filter-tag="all">Tất cả</button>
          ${tagInfos
            .map(
              (t) => `
              <button type="button" class="deck-chip ${vocabFilters.tag === t.name ? "active" : ""}" style="padding:4px 10px;font-size:12px;" data-filter-tag="${esc(
                t.name
              )}">#${esc(t.name)} (${t.count})</button>`
            )
            .join("")}
        </div>`
      : "";

  const activeDeckObj = appState.decks.find((d) => d.id === vocabFilters.deckId);

  const tagOptions = [
    `<option value="all">Tất cả nhãn</option>`,
    ...tagInfos.map((t) => `<option value="${esc(t.name)}" ${vocabFilters.tag === t.name ? "selected" : ""}>#${esc(t.name)} (${t.count})</option>`)
  ].join("");

  const deckMoveOptions = appState.decks
    .map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`)
    .join("");

  const batchBarHtml =
    filtered.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px;padding:10px 14px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;cursor:pointer;">
            <input type="checkbox" id="v-select-all" ${
              filtered.length > 0 && filtered.every((c) => selectedCardIds.has(c.id)) ? "checked" : ""
            } />
            Chọn tất cả (${selectedCardIds.size}/${filtered.length})
          </label>
          ${
            selectedCardIds.size > 0
              ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-left:auto;">
                   <select class="select" id="v-batch-deck" style="padding:5px 8px;font-size:12px;">${deckMoveOptions}</select>
                   <button type="button" class="btn btn-secondary btn-sm" id="v-batch-move">Chuyển bộ</button>
                   <input type="text" class="input" id="v-batch-tag-input" style="padding:5px 8px;font-size:12px;width:130px;" placeholder="Nhãn muốn gắn…" />
                   <button type="button" class="btn btn-secondary btn-sm" id="v-batch-add-tag">+ Gắn nhãn</button>
                   <button type="button" class="btn btn-danger btn-sm" id="v-batch-del">Xoá (${selectedCardIds.size})</button>
                 </div>`
              : `<span style="margin-left:auto;font-size:12px;color:#64748b;">Tick chọn nhiều từ để chuyển bộ, gắn nhãn hoặc xoá hàng loạt</span>`
          }
        </div>`
      : "";

  const cardsHtml =
    filtered.length === 0
      ? `<div class="card empty-state">Không tìm thấy từ vựng nào phù hợp với bộ lọc.</div>`
      : `<div class="vocab-list">
          ${filtered
            .map((c) => {
              const mastery = getCardMastery(c);
              const masteryLabel = mastery === "mastered" ? "Thành thạo" : mastery === "learning" ? "Đang học" : "Mới";
              const deckName = appState.decks.find((d) => d.id === c.deckId)?.name || "Mặc định";
              const isChecked = selectedCardIds.has(c.id);
              return `
                <div class="vocab-item" style="${isChecked ? "border-color:#4f46e5;box-shadow:0 0 0 2px #eef2ff;" : ""}">
                  <div class="vocab-head">
                    <div style="display:flex;align-items:flex-start;gap:8px;">
                      <input type="checkbox" class="v-card-check" data-id="${esc(c.id)}" ${isChecked ? "checked" : ""} style="margin-top:5px;cursor:pointer;" />
                      <div>
                        <div class="vocab-word">${esc(c.word)}</div>
                        ${c.phonetic ? `<div class="vocab-ipa">${esc(c.phonetic)}</div>` : ""}
                      </div>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm v-speak" data-id="${esc(c.id)}">🔊</button>
                  </div>

                  <div class="vocab-meaning">${esc(c.meaning)}</div>

                  <div style="display:flex;flex-wrap:wrap;gap:5px;">
                    <span class="badge badge-${mastery}">${masteryLabel}</span>
                    ${c.pos ? `<span class="badge">${esc(c.pos)}</span>` : ""}
                    <span class="badge">${esc(deckName)}</span>
                    <span class="badge">${formatDueLabel(c)}</span>
                    ${(c.tags || [])
                      .map(
                        (t) =>
                          `<button type="button" class="badge badge-tag v-tag-jump" data-tag="${esc(t)}" style="border:none;cursor:pointer;">#${esc(t)}</button>`
                      )
                      .join("")}
                  </div>

                  ${
                    c.examples?.[0]
                      ? `<div style="font-size:12px;color:#475569;background:#f8fafc;padding:6px 8px;border-radius:8px;">
                          <div>• ${esc(c.examples[0].en)}</div>
                          ${c.examples[0].vi ? `<div style="color:#64748b;">${esc(c.examples[0].vi)}</div>` : ""}
                        </div>`
                      : ""
                  }

                  ${
                    c.sourceUrl
                      ? `<div style="font-size:11px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                           Nguồn: <a href="${esc(c.sourceUrl)}" target="_blank" rel="noreferrer">${esc(c.sourceUrl)}</a>
                         </div>`
                      : ""
                  }

                  <div class="vocab-actions">
                    <button type="button" class="btn btn-secondary btn-sm v-edit" data-id="${esc(c.id)}">Sửa</button>
                    <button type="button" class="btn btn-danger btn-sm v-del" data-id="${esc(c.id)}">Xoá</button>
                  </div>
                </div>`;
            })
            .join("")}
        </div>`;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Bộ từ vựng &amp; Sổ tay</h1>
        <p class="page-sub">Quản lý bộ từ, nhãn phân loại, thao tác hàng loạt và lịch ôn tập.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-secondary" id="v-import-excel">📥 Nhập Excel / CSV</button>
        <button class="btn btn-secondary" id="v-manage-tags">🏷️ Quản lý nhãn</button>
        <button class="btn btn-secondary" id="v-new-deck">+ Tạo bộ từ</button>
        <button class="btn btn-primary" id="v-new-card">+ Thêm từ mới</button>
      </div>
    </div>

    <div class="deck-strip">${deckStripHtml}</div>

    ${
      activeDeckObj
        ? `<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
             <span style="font-size:13px;color:#475569;">Đang xem bộ: <strong>${esc(activeDeckObj.name)}</strong>${
            activeDeckObj.description ? ` — ${esc(activeDeckObj.description)}` : ""
          }</span>
             <button class="btn btn-secondary btn-sm" id="v-edit-deck">Sửa bộ từ</button>
             ${
               activeDeckObj.id !== "deck-default"
                 ? `<button class="btn btn-danger btn-sm" id="v-delete-deck">Xoá bộ từ này</button>`
                 : ""
             }
           </div>`
        : ""
    }

    ${tagStripHtml}

    <div class="filter-bar">
      <input type="search" class="input" id="v-search" style="flex:1;min-width:190px;" placeholder="Tìm từ vựng, nghĩa, ghi chú…" value="${esc(vocabFilters.query)}" />
      <select class="select" id="v-tag">${tagOptions}</select>
      <select class="select" id="v-mastery">
        <option value="all" ${vocabFilters.mastery === "all" ? "selected" : ""}>Mọi mức độ</option>
        <option value="new" ${vocabFilters.mastery === "new" ? "selected" : ""}>Mới</option>
        <option value="learning" ${vocabFilters.mastery === "learning" ? "selected" : ""}>Đang học</option>
        <option value="mastered" ${vocabFilters.mastery === "mastered" ? "selected" : ""}>Thành thạo</option>
      </select>
      <select class="select" id="v-pos">
        <option value="all" ${vocabFilters.pos === "all" ? "selected" : ""}>Mọi từ loại</option>
        <option value="noun" ${vocabFilters.pos === "noun" ? "selected" : ""}>Noun</option>
        <option value="verb" ${vocabFilters.pos === "verb" ? "selected" : ""}>Verb</option>
        <option value="adjective" ${vocabFilters.pos === "adjective" ? "selected" : ""}>Adjective</option>
        <option value="adverb" ${vocabFilters.pos === "adverb" ? "selected" : ""}>Adverb</option>
        <option value="phrase" ${vocabFilters.pos === "phrase" ? "selected" : ""}>Phrase</option>
        <option value="sentence" ${vocabFilters.pos === "sentence" ? "selected" : ""}>Sentence</option>
      </select>
      <label style="display:flex;align-items:center;gap:5px;font-size:13px;cursor:pointer;">
        <input type="checkbox" id="v-due" ${vocabFilters.dueOnly ? "checked" : ""} />
        Đến hạn
      </label>
    </div>

    ${batchBarHtml}
    ${cardsHtml}
  `;

  container.querySelectorAll("[data-deck]").forEach((chip) => {
    chip.addEventListener("click", () => {
      vocabFilters.deckId = chip.dataset.deck;
      renderVocabTab();
    });
  });

  container.querySelectorAll("[data-filter-tag], .v-tag-jump").forEach((chip) => {
    chip.addEventListener("click", () => {
      const targetTag = chip.dataset.filterTag || chip.dataset.tag;
      vocabFilters.tag = vocabFilters.tag === targetTag && targetTag !== "all" ? "all" : targetTag;
      renderVocabTab();
    });
  });

  container.querySelector("#v-search").addEventListener("input", (e) => {
    vocabFilters.query = e.target.value;
    renderVocabTab();
    const s = container.querySelector("#v-search");
    s?.focus();
    s?.setSelectionRange(s.value.length, s.value.length);
  });
  container.querySelector("#v-tag").addEventListener("change", (e) => {
    vocabFilters.tag = e.target.value;
    renderVocabTab();
  });
  container.querySelector("#v-mastery").addEventListener("change", (e) => {
    vocabFilters.mastery = e.target.value;
    renderVocabTab();
  });
  container.querySelector("#v-pos").addEventListener("change", (e) => {
    vocabFilters.pos = e.target.value;
    renderVocabTab();
  });
  container.querySelector("#v-due").addEventListener("change", (e) => {
    vocabFilters.dueOnly = e.target.checked;
    renderVocabTab();
  });

  container.querySelector("#v-import-excel").addEventListener("click", openSpreadsheetImportModal);
  container.querySelector("#v-manage-tags").addEventListener("click", openTagManagerModal);
  container.querySelector("#v-new-deck").addEventListener("click", () => openDeckModal(null));
  container.querySelector("#v-new-card").addEventListener("click", () => openCardModal(null));

  container.querySelector("#v-edit-deck")?.addEventListener("click", () => {
    if (activeDeckObj) openDeckModal(activeDeckObj);
  });

  container.querySelector("#v-delete-deck")?.addEventListener("click", async () => {
    if (confirm(`Xoá bộ "${activeDeckObj.name}"? Các từ trong bộ sẽ được chuyển về "Mặc định".`)) {
      await deleteDeck(activeDeckObj.id);
      vocabFilters.deckId = "all";
      await refreshState();
      renderVocabTab();
      showToast("Đã xoá bộ từ vựng.");
    }
  });

  // Batch handlers
  container.querySelector("#v-select-all")?.addEventListener("change", (e) => {
    if (e.target.checked) {
      filtered.forEach((c) => selectedCardIds.add(c.id));
    } else {
      filtered.forEach((c) => selectedCardIds.delete(c.id));
    }
    renderVocabTab();
  });

  container.querySelectorAll(".v-card-check").forEach((cb) => {
    cb.addEventListener("change", (e) => {
      if (e.target.checked) selectedCardIds.add(cb.dataset.id);
      else selectedCardIds.delete(cb.dataset.id);
      renderVocabTab();
    });
  });

  container.querySelector("#v-batch-move")?.addEventListener("click", async () => {
    const targetDeckId = container.querySelector("#v-batch-deck").value;
    const count = await batchUpdateCards(Array.from(selectedCardIds), { moveDeckId: targetDeckId });
    selectedCardIds.clear();
    await refreshState();
    renderVocabTab();
    showToast(`Đã chuyển ${count} từ sang bộ mới.`);
  });

  container.querySelector("#v-batch-add-tag")?.addEventListener("click", async () => {
    const tagVal = container.querySelector("#v-batch-tag-input").value.trim();
    if (!tagVal) return;
    const count = await batchUpdateCards(Array.from(selectedCardIds), { addTag: tagVal });
    selectedCardIds.clear();
    await refreshState();
    renderVocabTab();
    showToast(`Đã gắn nhãn cho ${count} từ.`);
  });

  container.querySelector("#v-batch-del")?.addEventListener("click", async () => {
    if (!confirm(`Xoá ${selectedCardIds.size} từ vựng đã chọn?`)) return;
    const count = await batchUpdateCards(Array.from(selectedCardIds), { deleteCards: true });
    selectedCardIds.clear();
    await refreshState();
    renderVocabTab();
    showToast(`Đã xoá ${count} từ vựng.`);
  });

  container.querySelectorAll(".v-speak").forEach((btn) => {
    btn.addEventListener("click", () => {
      const card = appState.cards.find((c) => c.id === btn.dataset.id);
      if (card) playPronunciation(card.word, { audioUrl: card.audioUrl, lang: "en-US" });
    });
  });

  container.querySelectorAll(".v-edit").forEach((btn) => {
    btn.addEventListener("click", () => {
      const card = appState.cards.find((c) => c.id === btn.dataset.id);
      if (card) openCardModal(card);
    });
  });

  container.querySelectorAll(".v-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const card = appState.cards.find((c) => c.id === btn.dataset.id);
      if (card && confirm(`Xoá từ "${card.word}" khỏi sổ tay?`)) {
        await deleteCard(card.id);
        await refreshState();
        renderVocabTab();
        showToast("Đã xoá từ vựng.");
      }
    });
  });
}

function openDeckModal(existingDeck = null) {
  const isEdit = Boolean(existingDeck);
  const dlg = openModal(`
    <h3 style="margin-top:0;">${isEdit ? "Chỉnh sửa bộ từ vựng" : "Tạo bộ từ vựng mới"}</h3>
    <div class="form-group">
      <label>Tên bộ từ</label>
      <input type="text" class="input" id="m-deck-name" value="${esc(existingDeck?.name || "")}" placeholder="Ví dụ: Giao tiếp du lịch, TOEIC 700+" />
    </div>
    <div class="form-group">
      <label>Màu đại diện</label>
      <input type="color" id="m-deck-color" value="${esc(existingDeck?.color || "#4F46E5")}" style="width:60px;height:36px;border:none;cursor:pointer;" />
    </div>
    <div class="form-group">
      <label>Mô tả (tuỳ chọn)</label>
      <input type="text" class="input" id="m-deck-desc" value="${esc(existingDeck?.description || "")}" placeholder="Ghi chú ngắn về bộ từ này" />
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
      <button class="btn btn-secondary" id="m-cancel">Huỷ</button>
      <button class="btn btn-primary" id="m-save">${isEdit ? "Lưu thay đổi" : "Tạo bộ từ"}</button>
    </div>
  `);

  dlg.querySelector("#m-cancel").addEventListener("click", closeModal);
  dlg.querySelector("#m-save").addEventListener("click", async () => {
    const name = dlg.querySelector("#m-deck-name").value.trim();
    const color = dlg.querySelector("#m-deck-color").value;
    const description = dlg.querySelector("#m-deck-desc").value.trim();
    if (!name) {
      alert("Tên bộ từ không được để trống.");
      return;
    }
    try {
      if (isEdit) {
        await updateDeck(existingDeck.id, { name, color, description });
        showToast(`Đã cập nhật bộ "${name}".`);
      } else {
        const d = await createDeck({ name, color, description });
        vocabFilters.deckId = d.id;
        showToast(`Đã tạo bộ "${d.name}".`);
      }
      closeModal();
      await refreshState();
      renderVocabTab();
    } catch (err) {
      alert(err.message);
    }
  });
}

function openSpreadsheetImportModal() {
  let parsedResult = null;
  const deckOpts = appState.decks
    .map(
      (d) =>
        `<option value="${esc(d.id)}" ${
          d.id === (vocabFilters.deckId !== "all" ? vocabFilters.deckId : "deck-default") ? "selected" : ""
        }>${esc(d.name)}</option>`
    )
    .join("");

  const dlg = openModal(`
    <h3 style="margin-top:0;">Nhập bộ từ bằng mẫu Excel (.xlsx) / CSV</h3>
    <p style="font-size:13px;color:#64748b;margin-top:0;">
      Tải file mẫu về điền từ vựng trên Excel / Google Sheets, sau đó tải lên để tạo bộ từ nhanh chóng.
    </p>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button type="button" class="btn btn-secondary btn-sm" id="imp-dl-xlsx">⬇️ Tải mẫu Excel (.xlsx)</button>
      <button type="button" class="btn btn-secondary btn-sm" id="imp-dl-csv">⬇️ Tải mẫu CSV (.csv)</button>
    </div>

    <details style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:#475569;">
      <summary style="cursor:pointer;font-weight:700;color:#334155;">Cấu trúc cột hỗ trợ (tiếng Anh hoặc tiếng Việt)</summary>
      <div style="margin-top:6px;line-height:1.6;">
        • <strong>word</strong> (hoặc <em>Từ vựng</em>): Bắt buộc<br/>
        • <strong>meaning</strong> (hoặc <em>Nghĩa</em>): Bắt buộc<br/>
        • <strong>phonetic</strong> (<em>Phiên âm</em>), <strong>pos</strong> (<em>Từ loại</em>), <strong>deck</strong> (<em>Bộ từ</em>), <strong>tags</strong> (<em>Nhãn</em>, cách nhau bởi dấu phẩy), <strong>example_en</strong>, <strong>example_vi</strong>, <strong>notes</strong>: Tuỳ chọn.
      </div>
    </details>

    <div class="form-group">
      <label>1. Chọn tệp Excel (.xlsx) hoặc CSV (.csv) đã điền</label>
      <input type="file" id="imp-file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" class="input" />
    </div>

    <div id="imp-preview" style="margin-bottom:12px;"></div>

    <div class="form-group">
      <label>2. Lưu vào bộ từ nào?</label>
      <select class="select" id="imp-target-mode">
        <option value="by-column">Theo cột "deck / Bộ từ" trong file (tự tạo bộ mới nếu chưa có)</option>
        <option value="existing-deck">Gộp tất cả vào một bộ từ có sẵn</option>
        <option value="new-deck">Tạo một bộ từ mới cho toàn bộ file này</option>
      </select>
    </div>

    <div id="imp-existing-wrap" class="form-group" style="display:none;">
      <label>Chọn bộ từ có sẵn</label>
      <select class="select" id="imp-existing-deck">${deckOpts}</select>
    </div>

    <div id="imp-new-wrap" style="display:none;grid-template-columns:1fr auto;gap:10px;margin-bottom:12px;">
      <div class="form-group" style="margin-bottom:0;">
        <label>Tên bộ từ mới</label>
        <input type="text" class="input" id="imp-new-deck-name" placeholder="Ví dụ: Từ vựng TOEIC Part 5" />
      </div>
      <div class="form-group" style="margin-bottom:0;">
        <label>Màu</label>
        <input type="color" id="imp-new-deck-color" value="#0EA5E9" style="width:50px;height:36px;border:none;cursor:pointer;" />
      </div>
    </div>

    <div class="form-group">
      <label>Gắn thêm nhãn chung cho cả đợt nhập (tuỳ chọn)</label>
      <input type="text" class="input" id="imp-extra-tags" placeholder="vd: bai-1, toeic" />
    </div>

    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
      <button type="button" class="btn btn-secondary" id="imp-cancel">Huỷ</button>
      <button type="button" class="btn btn-primary" id="imp-confirm" disabled>Nhập vào sổ tay</button>
    </div>
  `);

  const modeSelect = dlg.querySelector("#imp-target-mode");
  const existingWrap = dlg.querySelector("#imp-existing-wrap");
  const newWrap = dlg.querySelector("#imp-new-wrap");
  const previewEl = dlg.querySelector("#imp-preview");
  const confirmBtn = dlg.querySelector("#imp-confirm");

  modeSelect.addEventListener("change", () => {
    existingWrap.style.display = modeSelect.value === "existing-deck" ? "flex" : "none";
    newWrap.style.display = modeSelect.value === "new-deck" ? "grid" : "none";
  });

  dlg.querySelector("#imp-cancel").addEventListener("click", closeModal);

  dlg.querySelector("#imp-dl-xlsx").addEventListener("click", () => {
    const bytes = buildXlsxTemplateBytes();
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "en-vi-mau-tu-vung.xlsx";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải file mẫu Excel (.xlsx).");
  });

  dlg.querySelector("#imp-dl-csv").addEventListener("click", () => {
    const csv = buildCsvTemplate();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "en-vi-mau-tu-vung.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải file mẫu CSV (.csv).");
  });

  dlg.querySelector("#imp-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    parsedResult = null;
    confirmBtn.disabled = true;
    previewEl.innerHTML = `<div style="color:#64748b;font-size:13px;">Đang đọc tệp…</div>`;

    try {
      const lower = file.name.toLowerCase();
      let rows;
      if (lower.endsWith(".xlsx")) {
        const buf = await file.arrayBuffer();
        rows = await parseXlsxRows(buf);
      } else if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
        const text = await file.text();
        rows = parseCsvRows(text);
      } else {
        throw new Error("Chỉ hỗ trợ định dạng .xlsx hoặc .csv (nếu dùng .xls cũ, hãy Save As sang .xlsx trong Excel).");
      }

      parsedResult = mapRowsToVocabulary(rows);
      if (parsedResult.items.length === 0) {
        throw new Error("Không có dòng nào đủ cột Từ vựng và Nghĩa.");
      }

      const previewRows = parsedResult.items
        .slice(0, 5)
        .map(
          (it) => `
          <tr>
            <td style="padding:4px 6px;border-bottom:1px solid #e2e8f0;font-weight:600;">${esc(it.word)}</td>
            <td style="padding:4px 6px;border-bottom:1px solid #e2e8f0;">${esc(it.meaning)}</td>
            <td style="padding:4px 6px;border-bottom:1px solid #e2e8f0;color:#4f46e5;">${esc(it.deckName || "—")}</td>
            <td style="padding:4px 6px;border-bottom:1px solid #e2e8f0;color:#64748b;">${esc((it.tags || []).join(", "))}</td>
          </tr>`
        )
        .join("");

      previewEl.innerHTML = `
        <div style="background:#ecfdf5;color:#065f46;padding:8px 10px;border-radius:8px;font-size:12px;font-weight:600;margin-bottom:8px;">
          ✅ Đọc thành công ${parsedResult.items.length} từ vựng${
            parsedResult.skipped.length > 0 ? ` (bỏ qua ${parsedResult.skipped.length} dòng trống)` : ""
          }.
        </div>
        <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:8px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:left;">
            <thead>
              <tr style="background:#f8fafc;color:#475569;">
                <th style="padding:5px 6px;border-bottom:1px solid #e2e8f0;">Từ vựng</th>
                <th style="padding:5px 6px;border-bottom:1px solid #e2e8f0;">Nghĩa</th>
                <th style="padding:5px 6px;border-bottom:1px solid #e2e8f0;">Bộ từ</th>
                <th style="padding:5px 6px;border-bottom:1px solid #e2e8f0;">Nhãn</th>
              </tr>
            </thead>
            <tbody>${previewRows}</tbody>
          </table>
        </div>
        ${
          parsedResult.items.length > 5
            ? `<div style="font-size:11px;color:#64748b;margin-top:4px;">…và ${parsedResult.items.length - 5} từ khác.</div>`
            : ""
        }
      `;
      confirmBtn.disabled = false;
      confirmBtn.textContent = `Nhập ${parsedResult.items.length} từ vựng`;
    } catch (err) {
      previewEl.innerHTML = `<div style="background:#fef2f2;color:#b91c1c;padding:8px 10px;border-radius:8px;font-size:12px;">❌ ${esc(
        err.message
      )}</div>`;
    }
  });

  confirmBtn.addEventListener("click", async () => {
    if (!parsedResult?.items?.length) return;
    try {
      const targetMode = modeSelect.value;
      const summary = await importSpreadsheetItems(parsedResult.items, {
        targetMode,
        targetDeckId: dlg.querySelector("#imp-existing-deck").value,
        newDeckName: dlg.querySelector("#imp-new-deck-name").value,
        newDeckColor: dlg.querySelector("#imp-new-deck-color").value,
        defaultTags: dlg.querySelector("#imp-extra-tags").value
      });

      if (targetMode === "existing-deck" || targetMode === "new-deck") {
        vocabFilters.deckId = summary.finalDeckId;
      } else {
        vocabFilters.deckId = "all";
      }

      closeModal();
      await refreshState();
      renderVocabTab();
      showToast(
        `Đã nhập +${summary.added} từ mới, cập nhật ${summary.updated} từ${
          summary.createdDecks > 0 ? `, tạo ${summary.createdDecks} bộ từ mới` : ""
        }!`
      );
    } catch (err) {
      alert(err.message);
    }
  });
}

function openTagManagerModal() {
  const renderBody = () => {
    const tagInfos = getAllTagsWithCounts(appState.cards, appState.settings?.customTags);
    const listHtml =
      tagInfos.length === 0
        ? `<div style="color:#64748b;padding:12px 0;">Chưa có nhãn nào.</div>`
        : tagInfos
            .map(
              (t) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:8px;">
                <div>
                  <span class="badge badge-tag">#${esc(t.name)}</span>
                  <span style="font-size:12px;color:#64748b;margin-left:6px;">${t.count} từ</span>
                </div>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-secondary btn-sm tm-rename" data-tag="${esc(t.name)}">Đổi tên / Gộp</button>
                  <button type="button" class="btn btn-danger btn-sm tm-delete" data-tag="${esc(t.name)}">Xoá</button>
                </div>
              </div>`
            )
            .join("");

    const dlg = openModal(`
      <h3 style="margin-top:0;">Quản lý nhãn phân loại (Tags)</h3>
      <p style="font-size:13px;color:#64748b;margin-top:0;">Tạo nhãn sẵn để chọn nhanh khi lưu từ, hoặc đổi tên / gộp nhãn hàng loạt.</p>

      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <input type="text" class="input" id="tm-new-tag" style="flex:1;" placeholder="Tên nhãn mới (vd: business, phrasal-verb)" />
        <button type="button" class="btn btn-primary btn-sm" id="tm-add-btn">+ Thêm nhãn</button>
      </div>

      <div style="max-height:320px;overflow-y:auto;">${listHtml}</div>

      <div style="display:flex;justify-content:flex-end;margin-top:14px;">
        <button type="button" class="btn btn-secondary" id="tm-close">Đóng</button>
      </div>
    `);

    dlg.querySelector("#tm-close").addEventListener("click", closeModal);

    dlg.querySelector("#tm-add-btn").addEventListener("click", async () => {
      const val = dlg.querySelector("#tm-new-tag").value;
      try {
        const added = await addCustomTag(val);
        await refreshState();
        renderVocabTab();
        showToast(`Đã thêm nhãn #${added}`);
        renderBody();
      } catch (err) {
        alert(err.message);
      }
    });

    dlg.querySelectorAll(".tm-rename").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const oldTag = btn.dataset.tag;
        const newTag = prompt(`Đổi tên nhãn "#${oldTag}" thành (nếu trùng nhãn có sẵn sẽ tự gộp):`, oldTag);
        if (!newTag || newTag.trim() === oldTag) return;
        try {
          const changed = await renameTagEverywhere(oldTag, newTag);
          if (vocabFilters.tag === oldTag) vocabFilters.tag = normalizeTags(newTag)[0] || "all";
          await refreshState();
          renderVocabTab();
          showToast(`Đã cập nhật nhãn trên ${changed} từ.`);
          renderBody();
        } catch (err) {
          alert(err.message);
        }
      });
    });

    dlg.querySelectorAll(".tm-delete").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const t = btn.dataset.tag;
        if (!confirm(`Xoá nhãn "#${t}" khỏi tất cả các từ? (Từ vựng vẫn giữ nguyên)`)) return;
        const changed = await deleteTagEverywhere(t);
        if (vocabFilters.tag === t) vocabFilters.tag = "all";
        await refreshState();
        renderVocabTab();
        showToast(`Đã gỡ nhãn #${t} khỏi ${changed} từ.`);
        renderBody();
      });
    });
  };

  renderBody();
}

function openCardModal(existingCard) {
  const isEdit = Boolean(existingCard);
  const deckOpts = appState.decks
    .map(
      (d) =>
        `<option value="${esc(d.id)}" ${
          d.id === (existingCard?.deckId || (vocabFilters.deckId !== "all" ? vocabFilters.deckId : "deck-default"))
            ? "selected"
            : ""
        }>${esc(d.name)}</option>`
    )
    .join("");

  const ex0 = existingCard?.examples?.[0] || { en: "", vi: "" };
  const allTagInfos = getAllTagsWithCounts(appState.cards, appState.settings?.customTags).slice(0, 16);
  const currentCardTags = existingCard?.tags || [];
  const quickTagChipsHtml =
    allTagInfos.length > 0
      ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">
          ${allTagInfos
            .map(
              (t) =>
                `<button type="button" class="deck-chip mc-tag-pill ${
                  currentCardTags.includes(t.name) ? "active" : ""
                }" style="padding:3px 9px;font-size:11px;" data-tag="${esc(t.name)}">#${esc(t.name)}</button>`
            )
            .join("")}
        </div>`
      : "";

  const dlg = openModal(`
    <h3 style="margin-top:0;">${isEdit ? "Chỉnh sửa từ vựng" : "Thêm từ vựng mới"}</h3>

    <div class="form-group">
      <label>Từ / Cụm từ tiếng Anh</label>
      <div style="display:flex;gap:8px;">
        <input type="text" class="input" id="mc-word" style="flex:1;" value="${esc(existingCard?.word || "")}" placeholder="Ví dụ: resilient" />
        <button type="button" class="btn btn-secondary btn-sm" id="mc-autofill">✨ Tự động tra</button>
      </div>
    </div>

    <div class="form-group">
      <label>Nghĩa tiếng Việt</label>
      <input type="text" class="input" id="mc-meaning" value="${esc(existingCard?.meaning || "")}" placeholder="Ví dụ: kiên cường, phục hồi nhanh" />
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="form-group">
        <label>Phiên âm IPA</label>
        <input type="text" class="input" id="mc-ipa" value="${esc(existingCard?.phonetic || "")}" placeholder="/rɪˈzɪliənt/" />
      </div>
      <div class="form-group">
        <label>Từ loại</label>
        <input type="text" class="input" id="mc-pos" value="${esc(existingCard?.pos || "")}" placeholder="noun, verb, adjective…" />
      </div>
    </div>

    <div class="form-group">
      <label>Bộ từ vựng</label>
      <select class="select" id="mc-deck">${deckOpts}</select>
    </div>

    <div class="form-group">
      <label>Nhãn phân loại (chọn nhanh hoặc gõ thêm, cách nhau bởi dấu phẩy)</label>
      <input type="text" class="input" id="mc-tags" value="${esc(currentCardTags.join(", "))}" placeholder="ielts, work" />
      ${quickTagChipsHtml}
    </div>

    <div class="form-group">
      <label>Câu ví dụ tiếng Anh</label>
      <input type="text" class="input" id="mc-ex-en" value="${esc(ex0.en)}" placeholder="She remained resilient despite setbacks." />
    </div>
    <div class="form-group">
      <label>Dịch câu ví dụ</label>
      <input type="text" class="input" id="mc-ex-vi" value="${esc(ex0.vi)}" placeholder="Cô ấy vẫn kiên cường bất chấp trở ngại." />
    </div>

    <div class="form-group">
      <label>Ghi chú cá nhân</label>
      <textarea class="textarea" id="mc-notes" rows="2" placeholder="Mẹo nhớ hoặc lưu ý ngữ pháp…">${esc(existingCard?.notes || "")}</textarea>
    </div>

    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
      <button class="btn btn-secondary" id="mc-cancel">Huỷ</button>
      <button class="btn btn-primary" id="mc-save">${isEdit ? "Lưu thay đổi" : "Thêm từ vựng"}</button>
    </div>
  `);

  let fetchedAudioUrl = existingCard?.audioUrl || "";

  const mcTagsInput = dlg.querySelector("#mc-tags");
  const syncMcTagPills = () => {
    const active = new Set(normalizeTags(mcTagsInput.value));
    dlg.querySelectorAll(".mc-tag-pill").forEach((pill) => {
      pill.classList.toggle("active", active.has(pill.dataset.tag));
    });
  };
  mcTagsInput.addEventListener("input", syncMcTagPills);
  dlg.querySelectorAll(".mc-tag-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const tag = pill.dataset.tag;
      const list = normalizeTags(mcTagsInput.value);
      const idx = list.indexOf(tag);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(tag);
      mcTagsInput.value = list.join(", ");
      syncMcTagPills();
    });
  });

  dlg.querySelector("#mc-cancel").addEventListener("click", closeModal);
  dlg.querySelector("#mc-autofill").addEventListener("click", () => {
    const word = dlg.querySelector("#mc-word").value.trim();
    if (!word) return;
    const btn = dlg.querySelector("#mc-autofill");
    btn.disabled = true;
    btn.textContent = "Đang tra…";
    chrome.runtime.sendMessage({ type: "TRANSLATE", text: word, direction: "en-vi" }, (res) => {
      btn.disabled = false;
      btn.textContent = "✨ Tự động tra";
      if (res?.ok && res.result) {
        const r = res.result;
        if (r.translatedText) dlg.querySelector("#mc-meaning").value = r.translatedText;
        if (r.phonetic) dlg.querySelector("#mc-ipa").value = r.phonetic;
        if (r.pos) dlg.querySelector("#mc-pos").value = r.pos;
        if (r.examples?.[0]) {
          dlg.querySelector("#mc-ex-en").value = r.examples[0].en || "";
          dlg.querySelector("#mc-ex-vi").value = r.examples[0].vi || "";
        }
        fetchedAudioUrl = r.audioUrl || fetchedAudioUrl;
      } else {
        showToast("Không thể tự động tra từ này.");
      }
    });
  });

  dlg.querySelector("#mc-save").addEventListener("click", async () => {
    const word = dlg.querySelector("#mc-word").value.trim();
    const meaning = dlg.querySelector("#mc-meaning").value.trim();
    const phonetic = dlg.querySelector("#mc-ipa").value.trim();
    const pos = dlg.querySelector("#mc-pos").value.trim();
    const deckId = dlg.querySelector("#mc-deck").value;
    const tags = dlg.querySelector("#mc-tags").value;
    const exEn = dlg.querySelector("#mc-ex-en").value.trim();
    const exVi = dlg.querySelector("#mc-ex-vi").value.trim();
    const notes = dlg.querySelector("#mc-notes").value.trim();

    const examples = exEn ? [{ en: exEn, vi: exVi }] : [];

    try {
      if (isEdit) {
        await updateCard(existingCard.id, {
          word,
          meaning,
          phonetic,
          audioUrl: fetchedAudioUrl,
          pos,
          deckId,
          tags,
          examples,
          notes
        });
        showToast("Đã cập nhật từ vựng.");
      } else {
        await saveCard({
          word,
          meaning,
          phonetic,
          audioUrl: fetchedAudioUrl,
          pos,
          deckId,
          tags,
          examples,
          notes
        });
        showToast("Đã thêm từ mới vào sổ tay.");
      }
      closeModal();
      await refreshState();
      renderVocabTab();
    } catch (err) {
      alert(err.message);
    }
  });
}

// ================= SETTINGS TAB =================
function sendRuntimeMsg(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(res);
      }
    });
  });
}

async function renderSettingsTab() {
  const container = document.getElementById("tab-settings");
  const s = appState.settings;
  const gh = await getGithubConfig();
  const deckOpts = appState.decks
    .map((d) => `<option value="${esc(d.id)}" ${s.defaultDeckId === d.id ? "selected" : ""}>${esc(d.name)}</option>`)
    .join("");

  const lastSyncText = gh.lastSyncedAt
    ? `${gh.lastSyncDirection === "pull" ? "Kéo về" : "Đẩy lên"} lúc ${new Date(gh.lastSyncedAt).toLocaleString("vi-VN")}`
    : "Chưa đồng bộ lần nào";

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Cài đặt &amp; Sao lưu</h1>
        <p class="page-sub">Tuỳ chỉnh hành vi dịch nhanh, đồng bộ GitHub Private Repo và sao lưu dữ liệu.</p>
      </div>
    </div>

    <div class="overview-grid">
      <div class="card">
        <h3 style="margin-top:0;">Cài đặt chung</h3>

        <label style="display:flex;align-items:center;gap:10px;margin-bottom:14px;cursor:pointer;">
          <input type="checkbox" id="set-autoselect" ${s.autoSelectPopup ? "checked" : ""} />
          <span>Hiện nút <strong>"Dịch"</strong> nổi khi bôi đen từ/câu trên web</span>
        </label>

        <label style="display:flex;align-items:center;gap:10px;margin-bottom:16px;cursor:pointer;">
          <input type="checkbox" id="set-autoplay" ${s.autoPlayAudio ? "checked" : ""} />
          <span>Tự động phát âm khi tra từ tiếng Anh đơn</span>
        </label>

        <div class="form-group">
          <label>Hướng dịch mặc định</label>
          <select class="select" id="set-dir">
            <option value="auto" ${s.defaultDirection === "auto" ? "selected" : ""}>Tự động nhận diện (Anh ↔ Việt)</option>
            <option value="en-vi" ${s.defaultDirection === "en-vi" ? "selected" : ""}>Anh → Việt</option>
            <option value="vi-en" ${s.defaultDirection === "vi-en" ? "selected" : ""}>Việt → Anh</option>
          </select>
        </div>

        <div class="form-group">
          <label>Bộ từ mặc định khi lưu nhanh</label>
          <select class="select" id="set-deck">${deckOpts}</select>
        </div>

        <div class="form-group">
          <label>Mục tiêu số từ ôn mỗi ngày</label>
          <input type="number" class="input" id="set-goal" min="5" max="200" value="${s.dailyGoal || 20}" />
        </div>

        <button class="btn btn-primary" id="set-save-btn">Lưu cài đặt</button>
      </div>

      <div class="card">
        <h3 style="margin-top:0;">Sao lưu tệp JSON &amp; Bộ từ mẫu</h3>
        <p style="color:#64748b;font-size:13px;">Xuất toàn bộ bộ từ, nhãn và lịch sử SM-2 ra tệp JSON để sao lưu thủ công.</p>

        <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px;">
          <button class="btn btn-secondary" id="set-export-btn">⬇️ Xuất dữ liệu từ vựng (JSON)</button>

          <label class="btn btn-secondary" style="cursor:pointer;">
            ⬆️ Nhập dữ liệu từ tệp JSON
            <input type="file" id="set-import-file" accept=".json,application/json" style="display:none;" />
          </label>

          <button class="btn btn-secondary" id="set-starter-btn">✨ Nạp thêm bộ từ vựng mẫu</button>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:18px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div>
          <h3 style="margin:0 0 4px;">Đồng bộ GitHub Private Repository</h3>
          <p style="margin:0;color:#64748b;font-size:13px;">
            Lưu toàn bộ từ vựng, bộ từ, nhãn và tiến độ SM-2 lên Private Repo của bạn (có lịch sử commit).
          </p>
        </div>
        <span class="badge">${esc(lastSyncText)}</span>
      </div>

      <details style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:13px;">
        <summary style="cursor:pointer;font-weight:700;color:#334155;">Hướng dẫn tạo Private Repo &amp; Token trong 1 phút</summary>
        <ol style="margin:8px 0 0;padding-left:18px;color:#475569;line-height:1.6;">
          <li>Tạo một <strong>Private Repository</strong> mới trên GitHub (ví dụ: <code>en-vi-vocab-backup</code>), tick chọn <em>Add a README file</em> để có sẵn nhánh <code>main</code>.</li>
          <li>Vào <strong>GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong> → Generate new token.</li>
          <li>Ở mục <strong>Repository access</strong>, chọn <em>Only select repositories</em> → chọn đúng repo vừa tạo.</li>
          <li>Ở mục <strong>Permissions → Repository permissions</strong>, đặt <strong>Contents: Read and write</strong>, rồi tạo token và dán vào ô bên dưới.</li>
        </ol>
      </details>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="form-group">
          <label>GitHub Username / Owner</label>
          <input type="text" class="input" id="gh-owner" value="${esc(gh.owner)}" placeholder="vd: nguyenvana" />
        </div>
        <div class="form-group">
          <label>Tên Private Repository</label>
          <input type="text" class="input" id="gh-repo" value="${esc(gh.repo)}" placeholder="vd: en-vi-vocab-backup" />
        </div>
        <div class="form-group">
          <label>Nhánh (Branch)</label>
          <input type="text" class="input" id="gh-branch" value="${esc(gh.branch || "main")}" placeholder="main" />
        </div>
        <div class="form-group">
          <label>Đường dẫn tệp lưu trên Repo</label>
          <input type="text" class="input" id="gh-filepath" value="${esc(gh.filePath || "en-vi-lingua-backup.json")}" placeholder="en-vi-lingua-backup.json" />
        </div>
      </div>

      <div class="form-group">
        <label>GitHub Personal Access Token (chỉ lưu cục bộ trên máy bạn, không gửi ra ngoài ngoài GitHub API)</label>
        <div style="display:flex;gap:8px;">
          <input type="password" class="input" id="gh-token" style="flex:1;" value="${esc(gh.token)}" placeholder="github_pat_... hoặc ghp_..." />
          <button type="button" class="btn btn-secondary btn-sm" id="gh-toggle-token">Hiện</button>
        </div>
      </div>

      <label style="display:flex;align-items:center;gap:8px;margin:10px 0 16px;cursor:pointer;">
        <input type="checkbox" id="gh-autosync" ${gh.autoSync ? "checked" : ""} />
        <span>Tự động đẩy lên GitHub sau khi thêm/sửa từ hoặc hoàn thành lượt ôn (Auto-sync)</span>
      </label>

      <div id="gh-status-msg" style="margin-bottom:12px;font-size:13px;color:${gh.lastSyncError ? "#dc2626" : "#475569"};">
        ${gh.lastSyncError ? `⚠️ Lần sync gần nhất bị lỗi: ${esc(gh.lastSyncError)}` : ""}
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button type="button" class="btn btn-secondary" id="gh-save-btn">Lưu cấu hình</button>
        <button type="button" class="btn btn-secondary" id="gh-verify-btn">🔌 Kiểm tra kết nối</button>
        <button type="button" class="btn btn-primary" id="gh-push-btn">⬆️ Đẩy lên GitHub</button>
        <button type="button" class="btn btn-secondary" id="gh-pull-merge-btn">⬇️ Kéo về (Gộp thông minh)</button>
        <button type="button" class="btn btn-danger" id="gh-pull-replace-btn">⬇️ Khôi phục ghi đè</button>
      </div>
    </div>
  `;

  container.querySelector("#set-save-btn").addEventListener("click", async () => {
    const patch = {
      autoSelectPopup: container.querySelector("#set-autoselect").checked,
      autoPlayAudio: container.querySelector("#set-autoplay").checked,
      defaultDirection: container.querySelector("#set-dir").value,
      defaultDeckId: container.querySelector("#set-deck").value,
      dailyGoal: Math.max(5, Math.min(200, Number(container.querySelector("#set-goal").value) || 20))
    };
    await saveSettings(patch);
    await refreshState();
    showToast("Đã lưu cài đặt!");
  });

  container.querySelector("#set-export-btn").addEventListener("click", async () => {
    const json = await exportVocabularyJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `en-vi-lingua-backup-${getLocalDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã xuất tệp sao lưu JSON.");
  });

  container.querySelector("#set-import-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const added = await importVocabularyJson(text);
      await refreshState();
      showToast(`Đã nhập thành công ${added} từ vựng mới!`);
    } catch (err) {
      alert(`Lỗi nhập tệp: ${err.message}`);
    }
    e.target.value = "";
  });

  container.querySelector("#set-starter-btn").addEventListener("click", async () => {
    const added = await loadStarterPack();
    await refreshState();
    showToast(added > 0 ? `Đã nạp thêm ${added} từ vựng mẫu!` : "Các từ vựng mẫu đã có sẵn trong sổ tay.");
  });

  // GitHub Sync handlers
  const readGhForm = () => ({
    owner: container.querySelector("#gh-owner").value.trim(),
    repo: container.querySelector("#gh-repo").value.trim(),
    branch: container.querySelector("#gh-branch").value.trim() || "main",
    filePath: container.querySelector("#gh-filepath").value.trim() || "en-vi-lingua-backup.json",
    token: container.querySelector("#gh-token").value.trim(),
    autoSync: container.querySelector("#gh-autosync").checked
  });

  const setGhStatus = (text, isError = false) => {
    const el = container.querySelector("#gh-status-msg");
    if (!el) return;
    el.style.color = isError ? "#dc2626" : "#047857";
    el.textContent = text;
  };

  container.querySelector("#gh-toggle-token").addEventListener("click", (e) => {
    const inp = container.querySelector("#gh-token");
    const isPwd = inp.type === "password";
    inp.type = isPwd ? "text" : "password";
    e.currentTarget.textContent = isPwd ? "Ẩn" : "Hiện";
  });

  container.querySelector("#gh-save-btn").addEventListener("click", async () => {
    await saveGithubConfig(readGhForm());
    showToast("Đã lưu cấu hình GitHub.");
    setGhStatus("✅ Đã lưu cấu hình kết nối GitHub.");
  });

  container.querySelector("#gh-verify-btn").addEventListener("click", async () => {
    const cfg = readGhForm();
    await saveGithubConfig(cfg);
    setGhStatus("Đang kiểm tra kết nối GitHub…");
    const res = await sendRuntimeMsg({ type: "GITHUB_VERIFY", config: cfg });
    if (!res?.ok) {
      setGhStatus(`❌ ${res?.error || "Kết nối thất bại"}`, true);
      return;
    }
    const { fullName, isPrivate, defaultBranch, fileExists } = res.info;
    setGhStatus(
      `✅ Kết nối thành công tới ${fullName} (${isPrivate ? "Private" : "Public"}, nhánh mặc định: ${defaultBranch}). ${
        fileExists ? "Đã có tệp backup trên repo." : "Chưa có tệp backup (sẽ tự tạo khi Đẩy lên)."
      }`
    );
  });

  container.querySelector("#gh-push-btn").addEventListener("click", async () => {
    const cfg = readGhForm();
    setGhStatus("Đang đẩy dữ liệu lên GitHub…");
    const res = await sendRuntimeMsg({ type: "GITHUB_PUSH", config: cfg });
    if (!res?.ok) {
      setGhStatus(`❌ ${res?.error || "Đẩy lên thất bại"}`, true);
      return;
    }
    showToast("Đã đồng bộ dữ liệu lên GitHub!");
    renderSettingsTab();
  });

  container.querySelector("#gh-pull-merge-btn").addEventListener("click", async () => {
    const cfg = readGhForm();
    setGhStatus("Đang kéo dữ liệu từ GitHub và gộp thông minh…");
    const res = await sendRuntimeMsg({ type: "GITHUB_PULL", config: cfg, mode: "merge" });
    if (!res?.ok) {
      setGhStatus(`❌ ${res?.error || "Kéo dữ liệu thất bại"}`, true);
      return;
    }
    await refreshState();
    const { added, updated, total } = res.summary;
    showToast(`Đã gộp xong: +${added} từ mới, cập nhật ${updated} từ (tổng ${total}).`);
    renderSettingsTab();
  });

  container.querySelector("#gh-pull-replace-btn").addEventListener("click", async () => {
    if (!confirm("Khôi phục ghi đè sẽ thay thế toàn bộ từ vựng hiện tại trên máy bằng bản trên GitHub. Tiếp tục?")) {
      return;
    }
    const cfg = readGhForm();
    setGhStatus("Đang khôi phục dữ liệu từ GitHub…");
    const res = await sendRuntimeMsg({ type: "GITHUB_PULL", config: cfg, mode: "replace" });
    if (!res?.ok) {
      setGhStatus(`❌ ${res?.error || "Khôi phục thất bại"}`, true);
      return;
    }
    await refreshState();
    showToast(`Đã khôi phục ${res.summary.total} từ vựng từ GitHub.`);
    renderSettingsTab();
  });
}

// Bootstrapping
async function init() {
  await refreshState();
  const initialHash = window.location.hash.replace(/^#/, "");
  switchTab(initialHash || "overview");
}

init();
