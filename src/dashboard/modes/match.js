import { buildMatchRound } from "../../shared/study-helpers.js";
import { filterCards, recordMatchBestTime } from "../../shared/storage.js";
import { playPronunciation } from "../../shared/tts.js";

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function createMatchController(container, { getState, onStateUpdated }) {
  let deckId = "all";
  let tag = "all";
  let pairCount = 6;
  let speakOnSelect = true;

  let round = null;
  let selectedLeft = null;
  let selectedRight = null;
  let matchedIds = new Set();
  let mistakes = 0;
  let startTime = null;
  let timerInterval = null;
  let finishedMs = null;

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function startTimer() {
    stopTimer();
    startTime = performance.now();
    timerInterval = setInterval(() => {
      const el = container.querySelector("#match-timer");
      if (el && startTime !== null) {
        const secs = ((performance.now() - startTime) / 1000).toFixed(1);
        el.textContent = `${secs}s`;
      }
    }, 100);
  }

  function startNewRound() {
    stopTimer();
    const { cards } = getState();
    const pool = filterCards(cards, { deckId, tag });
    round = buildMatchRound(pool, pairCount);
    selectedLeft = null;
    selectedRight = null;
    matchedIds = new Set();
    mistakes = 0;
    finishedMs = null;
    startTime = null;
    renderBoard();
    if (round.pairs.length >= 2) {
      startTimer();
    }
  }

  function render() {
    const state = getState();
    const allTags = Array.from(new Set(state.cards.flatMap((c) => c.tags || []))).sort();

    const deckOpts = [
      `<option value="all" ${deckId === "all" ? "selected" : ""}>Tất cả bộ từ</option>`,
      ...state.decks.map(
        (d) => `<option value="${esc(d.id)}" ${deckId === d.id ? "selected" : ""}>${esc(d.name)}</option>`
      )
    ].join("");

    const tagOpts = [
      `<option value="all" ${tag === "all" ? "selected" : ""}>Tất cả nhãn</option>`,
      ...allTags.map((t) => `<option value="${esc(t)}" ${tag === t ? "selected" : ""}>#${esc(t)}</option>`)
    ].join("");

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Match Word — Ghép cặp từ vựng</h1>
          <p class="page-sub">Chọn từ tiếng Anh ở cột trái và nghĩa tiếng Việt tương ứng ở cột phải nhanh nhất có thể.</p>
        </div>
        <button class="btn btn-primary" id="match-restart-btn">↻ Ván mới</button>
      </div>

      <div class="filter-bar">
        <select class="select" id="match-deck">${deckOpts}</select>
        <select class="select" id="match-tag">${tagOpts}</select>
        <select class="select" id="match-count">
          <option value="5" ${pairCount === 5 ? "selected" : ""}>5 cặp</option>
          <option value="6" ${pairCount === 6 ? "selected" : ""}>6 cặp</option>
          <option value="8" ${pairCount === 8 ? "selected" : ""}>8 cặp</option>
        </select>
        <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;margin-left:auto;">
          <input type="checkbox" id="match-speak" ${speakOnSelect ? "checked" : ""} />
          Phát âm khi chọn từ
        </label>
      </div>

      <div id="match-area"></div>
    `;

    container.querySelector("#match-deck").addEventListener("change", (e) => {
      deckId = e.target.value;
      startNewRound();
    });
    container.querySelector("#match-tag").addEventListener("change", (e) => {
      tag = e.target.value;
      startNewRound();
    });
    container.querySelector("#match-count").addEventListener("change", (e) => {
      pairCount = Number(e.target.value);
      startNewRound();
    });
    container.querySelector("#match-speak").addEventListener("change", (e) => {
      speakOnSelect = e.target.checked;
    });
    container.querySelector("#match-restart-btn").addEventListener("click", startNewRound);

    startNewRound();
  }

  function renderBoard() {
    const area = container.querySelector("#match-area");
    if (!area) return;
    const state = getState();

    if (!round || round.pairs.length < 2) {
      stopTimer();
      area.innerHTML = `<div class="card empty-state">Cần ít nhất 2 từ vựng trong bộ lọc hiện tại để chơi Match Word.</div>`;
      return;
    }

    const bestSecs = state.stats?.bestMatchTimeMs ? `${(state.stats.bestMatchTimeMs / 1000).toFixed(1)}s` : "—";

    if (finishedMs !== null) {
      const elapsedSec = (finishedMs / 1000).toFixed(1);
      area.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:44px;margin-bottom:8px;">🏆</div>
          <h2 style="margin:0 0 8px;">Hoàn thành xuất sắc!</h2>
          <p style="font-size:15px;color:#334155;margin:0 0 18px;">
            Thời gian: <strong>${elapsedSec}s</strong> • Ghép sai: <strong>${mistakes}</strong> lần • Kỷ lục: <strong>${bestSecs}</strong>
          </p>
          <button class="btn btn-primary" id="match-again-btn">Chơi ván mới</button>
        </div>
      `;
      area.querySelector("#match-again-btn")?.addEventListener("click", startNewRound);
      return;
    }

    const leftHtml = round.leftTiles
      .map((t) => {
        const isMatched = matchedIds.has(t.pairId);
        const isSelected = selectedLeft === t.pairId;
        return `
          <button type="button" class="match-tile ${isMatched ? "matched" : ""} ${isSelected ? "selected" : ""}"
            data-side="left" data-id="${esc(t.pairId)}" ${isMatched ? "disabled" : ""}>
            ${esc(t.text)}
            ${t.sub ? `<small>${esc(t.sub)}</small>` : ""}
          </button>`;
      })
      .join("");

    const rightHtml = round.rightTiles
      .map((t) => {
        const isMatched = matchedIds.has(t.pairId);
        const isSelected = selectedRight === t.pairId;
        return `
          <button type="button" class="match-tile ${isMatched ? "matched" : ""} ${isSelected ? "selected" : ""}"
            data-side="right" data-id="${esc(t.pairId)}" ${isMatched ? "disabled" : ""}>
            ${esc(t.text)}
            ${t.sub ? `<small>${esc(t.sub)}</small>` : ""}
          </button>`;
      })
      .join("");

    area.innerHTML = `
      <div class="card">
        <div class="match-stats">
          <span>⏱️ Thời gian: <strong id="match-timer">0.0s</strong></span>
          <span>✅ Đã ghép: <strong>${matchedIds.size} / ${round.pairs.length}</strong></span>
          <span>❌ Sai: <strong>${mistakes}</strong></span>
          <span style="margin-left:auto;color:#64748b;">Kỷ lục: ${bestSecs}</span>
        </div>
        <div class="match-board">
          <div class="match-col">${leftHtml}</div>
          <div class="match-col">${rightHtml}</div>
        </div>
      </div>
    `;

    area.querySelectorAll(".match-tile").forEach((btn) => {
      btn.addEventListener("click", () => handleTileClick(btn.dataset.side, btn.dataset.id, btn));
    });
  }

  async function handleTileClick(side, pairId, btnEl) {
    if (matchedIds.has(pairId)) return;

    if (side === "left") {
      selectedLeft = selectedLeft === pairId ? null : pairId;
      if (selectedLeft && speakOnSelect) {
        const tile = round.leftTiles.find((t) => t.pairId === pairId);
        if (tile) playPronunciation(tile.text, { audioUrl: tile.audioUrl, lang: "en-US" });
      }
    } else {
      selectedRight = selectedRight === pairId ? null : pairId;
    }

    if (selectedLeft && selectedRight) {
      if (selectedLeft === selectedRight) {
        matchedIds.add(selectedLeft);
        selectedLeft = null;
        selectedRight = null;

        if (matchedIds.size === round.pairs.length) {
          stopTimer();
          finishedMs = Math.round(performance.now() - startTime);
          await recordMatchBestTime(finishedMs);
          await onStateUpdated();
        }
        renderBoard();
      } else {
        mistakes++;
        const wrongL = selectedLeft;
        const wrongR = selectedRight;
        selectedLeft = null;
        selectedRight = null;

        // Visual shake before clearing selection
        const lBtn = container.querySelector(`.match-tile[data-side="left"][data-id="${CSS.escape(wrongL)}"]`);
        const rBtn = container.querySelector(`.match-tile[data-side="right"][data-id="${CSS.escape(wrongR)}"]`);
        lBtn?.classList.add("wrong");
        rBtn?.classList.add("wrong");
        setTimeout(() => {
          renderBoard();
        }, 320);
      }
    } else {
      // Just toggle selection highlight without losing timer text
      container.querySelectorAll(`.match-tile[data-side="${side}"]`).forEach((b) => {
        const activeId = side === "left" ? selectedLeft : selectedRight;
        b.classList.toggle("selected", b.dataset.id === activeId);
      });
    }
  }

  return {
    render,
    destroy: stopTimer
  };
}
