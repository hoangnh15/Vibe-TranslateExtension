import { isCardDue } from "../shared/sm2.js";
import { getAllTagsWithCounts, normalizeTags } from "../shared/storage.js";
import { playPronunciation } from "../shared/tts.js";

const inputEl = document.getElementById("input-text");
const translateBtn = document.getElementById("translate-btn");
const clearBtn = document.getElementById("clear-btn");
const resultBox = document.getElementById("result-box");
const streakPill = document.getElementById("streak-pill");
const duePill = document.getElementById("due-pill");
const dirButtons = document.querySelectorAll(".dir-btn");
const modeButtons = document.querySelectorAll(".mode-btn");

let currentDir = "auto";
let appState = { decks: [], cards: [], settings: {}, stats: {} };

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendMsg(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => resolve(res));
  });
}

async function loadState() {
  const res = await sendMsg({ type: "GET_STATE" });
  if (res?.ok && res.state) {
    appState = res.state;
    const now = Date.now();
    const dueCount = (appState.cards || []).filter((c) => isCardDue(c, now)).length;
    streakPill.textContent = `🔥 ${appState.stats?.streak || 0}`;
    duePill.textContent = `⏰ ${dueCount}`;

    const prefDir = appState.settings?.defaultDirection || "auto";
    setDirection(prefDir);
  }
}

function setDirection(dir) {
  currentDir = dir;
  dirButtons.forEach((b) => {
    b.classList.toggle("active", b.dataset.dir === dir);
  });
}

dirButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    setDirection(btn.dataset.dir);
    if (inputEl.value.trim()) {
      runTranslate();
    }
  });
});

clearBtn.addEventListener("click", () => {
  inputEl.value = "";
  resultBox.classList.add("hidden");
  resultBox.innerHTML = "";
  inputEl.focus();
});

inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    runTranslate();
  }
});

translateBtn.addEventListener("click", runTranslate);

modeButtons.forEach((btn) => {
  btn.addEventListener("click", async () => {
    await sendMsg({ type: "OPEN_DASHBOARD", hash: btn.dataset.hash });
    window.close();
  });
});

async function runTranslate() {
  const text = inputEl.value.trim();
  if (!text) return;

  resultBox.classList.remove("hidden");
  resultBox.innerHTML = `<div style="color:#64748b">Đang dịch…</div>`;

  const res = await sendMsg({ type: "TRANSLATE", text, direction: currentDir });
  if (!res?.ok) {
    resultBox.innerHTML = `<div class="error-msg">${escapeHtml(res?.error || "Dịch thất bại.")}</div>`;
    return;
  }

  renderResult(res.result);
}

function renderResult(r) {
  const englishText = r.sourceLang === "en" ? r.sourceText : r.translatedText;
  const vietnameseText = r.sourceLang === "en" ? r.translatedText : r.sourceText;
  const existingCard = (appState.cards || []).find(
    (c) => c.word.trim().toLowerCase() === englishText.trim().toLowerCase()
  );
  const initialDeckId = existingCard?.deckId || appState.settings?.defaultDeckId || "deck-default";
  const initialTags = existingCard?.tags || [];

  const allTags = getAllTagsWithCounts(appState.cards, appState.settings?.customTags).slice(0, 10);

  const deckOpts = (appState.decks || [])
    .map(
      (d) =>
        `<option value="${escapeHtml(d.id)}" ${d.id === initialDeckId ? "selected" : ""}>${escapeHtml(d.name)}</option>`
    )
    .join("");

  const dictHtml =
    r.dictEntries?.length > 0
      ? `<div class="res-dict">${r.dictEntries
          .slice(0, 3)
          .map((d) => `<div><strong>${escapeHtml(d.pos || "khác")}:</strong> ${escapeHtml(d.terms.slice(0, 5).join(", "))}</div>`)
          .join("")}</div>`
      : "";

  const exHtml =
    r.examples?.length > 0
      ? r.examples
          .slice(0, 2)
          .map(
            (ex) => `<div class="res-ex">
              <div>• ${escapeHtml(ex.en)}</div>
              ${ex.vi ? `<div class="res-ex-vi">${escapeHtml(ex.vi)}</div>` : ""}
            </div>`
          )
          .join("")
      : "";

  const quickTagsHtml =
    allTags.length > 0
      ? `<div class="quick-tags">
          ${allTags
            .map(
              (t) =>
                `<button type="button" class="tag-pill ${
                  initialTags.includes(t.name) ? "active" : ""
                }" data-tag="${escapeHtml(t.name)}">#${escapeHtml(t.name)}</button>`
            )
            .join("")}
        </div>`
      : "";

  resultBox.innerHTML = `
    <div class="res-head">
      <div>
        <div class="res-word">${escapeHtml(r.sourceText)}</div>
        <div class="res-badges">
          ${r.phonetic ? `<span class="badge">${escapeHtml(r.phonetic)}</span>` : ""}
          ${r.pos ? `<span class="badge pos">${escapeHtml(r.pos)}</span>` : ""}
          <span class="badge pos">${r.sourceLang.toUpperCase()} → ${r.targetLang.toUpperCase()}</span>
        </div>
      </div>
      <button type="button" class="speak-btn" id="popup-speak">🔊 Nghe</button>
    </div>

    <div class="res-trans">${escapeHtml(r.translatedText)}</div>
    ${dictHtml}
    ${exHtml}

    <div class="save-row">
      <select id="popup-deck" class="select-deck">${deckOpts}</select>
      <input id="popup-tags" class="input-tags" type="text" value="${escapeHtml(
        initialTags.join(", ")
      )}" placeholder="Nhãn (vd: ielts)" />
    </div>
    ${quickTagsHtml}
    <button type="button" id="popup-save" class="btn-primary">${
      existingCard ? "Cập nhật từ trong sổ" : "Lưu vào sổ tay học"
    }</button>
  `;

  const tagsInput = document.getElementById("popup-tags");
  const syncPills = () => {
    const active = new Set(normalizeTags(tagsInput?.value || ""));
    resultBox.querySelectorAll(".tag-pill").forEach((pill) => {
      pill.classList.toggle("active", active.has(pill.dataset.tag));
    });
  };
  tagsInput?.addEventListener("input", syncPills);
  resultBox.querySelectorAll(".tag-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const tag = pill.dataset.tag;
      const list = normalizeTags(tagsInput.value);
      const idx = list.indexOf(tag);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(tag);
      tagsInput.value = list.join(", ");
      syncPills();
    });
  });

  document.getElementById("popup-speak")?.addEventListener("click", () => {
    playPronunciation(englishText, { audioUrl: r.audioUrl, lang: "en-US" });
  });

  document.getElementById("popup-save")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const deckId = document.getElementById("popup-deck")?.value || "deck-default";
    const tags = document.getElementById("popup-tags")?.value || "";
    const saveRes = await sendMsg({
      type: "SAVE_CARD",
      payload: {
        word: englishText,
        meaning: vietnameseText,
        phonetic: r.phonetic || "",
        audioUrl: r.audioUrl || "",
        pos: r.pos || (r.isSentence ? "sentence" : ""),
        deckId,
        tags,
        examples: r.examples || []
      }
    });
    if (saveRes?.ok) {
      btn.textContent = saveRes.isUpdate ? "Đã cập nhật ✓" : "Đã lưu ✓";
      btn.classList.add("saved");
      await loadState();
    }
  });
}

loadState();
inputEl.focus();
