import { isCardDue, previewIntervals, RATINGS } from "../../shared/sm2.js";
import { filterCards, recordCardReview } from "../../shared/storage.js";
import { playPronunciation } from "../../shared/tts.js";

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function createFlashcardController(container, { getState, onStateUpdated, showToast }) {
  let deckId = "all";
  let tag = "all";
  let studyMode = "due"; // 'due' | 'all'
  let frontSide = "en"; // 'en' | 'vi'
  let queue = [];
  let completedCount = 0;
  let totalInitial = 0;
  let isFlipped = false;
  let keyHandler = null;

  function buildQueue() {
    const { cards } = getState();
    const now = Date.now();
    const filtered = filterCards(cards, {
      deckId,
      tag,
      dueOnly: studyMode === "due",
      now
    });
    // Prioritize overdue / older cards first
    queue = [...filtered].sort((a, b) => (a.nextReviewAt || 0) - (b.nextReviewAt || 0));
    completedCount = 0;
    totalInitial = queue.length;
    isFlipped = false;
  }

  function detachKeys() {
    if (keyHandler) {
      document.removeEventListener("keydown", keyHandler);
      keyHandler = null;
    }
  }

  function attachKeys() {
    detachKeys();
    keyHandler = (e) => {
      if (!container.classList.contains("active")) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (queue.length === 0) return;

      if (e.code === "Space") {
        e.preventDefault();
        toggleFlip();
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        const current = queue[0];
        if (current) playPronunciation(current.word, { audioUrl: current.audioUrl, lang: "en-US" });
      } else if (isFlipped && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key));
      }
    };
    document.addEventListener("keydown", keyHandler);
  }

  function toggleFlip() {
    isFlipped = !isFlipped;
    const cardEl = container.querySelector(".fc-card");
    const rateRow = container.querySelector("#fc-rate-row");
    if (cardEl) cardEl.classList.toggle("is-flipped", isFlipped);
    if (rateRow) rateRow.style.visibility = isFlipped ? "visible" : "hidden";
  }

  async function handleRate(rating) {
    const current = queue[0];
    if (!current) return;

    const res = await recordCardReview(current.id, rating);
    await onStateUpdated();

    queue.shift();
    if (rating === RATINGS.AGAIN && res?.card) {
      // Re-insert at the end of this session so learner recalls it again
      queue.push(res.card);
    } else {
      completedCount++;
    }

    isFlipped = false;
    renderSession();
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
          <h1 class="page-title">Flashcard — Học giãn cách SM-2</h1>
          <p class="page-sub">Nhấn Space để lật thẻ, phím 1–4 để đánh giá mức độ nhớ, R để nghe phát âm.</p>
        </div>
        <button class="btn btn-secondary" id="fc-reload-btn">↻ Tải lại hàng đợi</button>
      </div>

      <div class="filter-bar">
        <select class="select" id="fc-deck">${deckOpts}</select>
        <select class="select" id="fc-tag">${tagOpts}</select>
        <select class="select" id="fc-mode">
          <option value="due" ${studyMode === "due" ? "selected" : ""}>Chỉ từ đến hạn (SM-2)</option>
          <option value="all" ${studyMode === "all" ? "selected" : ""}>Ôn tự do tất cả từ</option>
        </select>
        <select class="select" id="fc-front">
          <option value="en" ${frontSide === "en" ? "selected" : ""}>Mặt trước: Tiếng Anh</option>
          <option value="vi" ${frontSide === "vi" ? "selected" : ""}>Mặt trước: Tiếng Việt</option>
        </select>
      </div>

      <div id="fc-stage-wrap"></div>
    `;

    container.querySelector("#fc-deck").addEventListener("change", (e) => {
      deckId = e.target.value;
      buildQueue();
      renderSession();
    });
    container.querySelector("#fc-tag").addEventListener("change", (e) => {
      tag = e.target.value;
      buildQueue();
      renderSession();
    });
    container.querySelector("#fc-mode").addEventListener("change", (e) => {
      studyMode = e.target.value;
      buildQueue();
      renderSession();
    });
    container.querySelector("#fc-front").addEventListener("change", (e) => {
      frontSide = e.target.value;
      isFlipped = false;
      renderSession();
    });
    container.querySelector("#fc-reload-btn").addEventListener("click", () => {
      buildQueue();
      renderSession();
    });

    buildQueue();
    renderSession();
    attachKeys();
  }

  function renderSession() {
    const wrap = container.querySelector("#fc-stage-wrap");
    if (!wrap) return;

    const state = getState();
    if (state.cards.length === 0) {
      wrap.innerHTML = `<div class="card empty-state">Chưa có từ vựng nào. Hãy thêm từ mới hoặc tra từ trên web!</div>`;
      return;
    }

    if (queue.length === 0) {
      const dueTotal = state.cards.filter((c) => isCardDue(c)).length;
      wrap.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:40px;margin-bottom:8px;">🎉</div>
          <h2 style="margin:0 0 8px;">${
            totalInitial > 0 ? "Hoàn thành phiên học!" : "Không có thẻ đến hạn trong bộ lọc này"
          }</h2>
          <p style="margin:0 0 18px;color:#64748b;">
            ${
              totalInitial > 0
                ? `Bạn đã ôn xong ${completedCount} thẻ trong phiên này.`
                : `Hiện có ${dueTotal} thẻ đến hạn trên toàn bộ sổ từ.`
            }
          </p>
          <button class="btn btn-primary" id="fc-free-study">Ôn tự do tất cả từ trong bộ này</button>
        </div>
      `;
      wrap.querySelector("#fc-free-study")?.addEventListener("click", () => {
        studyMode = "all";
        const modeSelect = container.querySelector("#fc-mode");
        if (modeSelect) modeSelect.value = "all";
        buildQueue();
        renderSession();
      });
      return;
    }

    const card = queue[0];
    const intervals = previewIntervals(card);
    const deckName = state.decks.find((d) => d.id === card.deckId)?.name || "Mặc định";

    const frontMain = frontSide === "en" ? card.word : card.meaning;
    const backMain = frontSide === "en" ? card.meaning : card.word;

    const exHtml = (card.examples || [])
      .slice(0, 2)
      .map(
        (ex) => `
        <div class="fc-example-box">
          <div><strong>•</strong> ${esc(ex.en)}</div>
          ${ex.vi ? `<div style="color:#475569;margin-top:2px;">${esc(ex.vi)}</div>` : ""}
        </div>`
      )
      .join("");

    wrap.innerHTML = `
      <div class="fc-stage">
        <div class="fc-status-row">
          <span>Bộ: ${esc(deckName)} • Còn lại: ${queue.length} thẻ</span>
          <span>Lặp lại: ${card.repetitions || 0} • Hệ số EF: ${card.easeFactor || 2.5}</span>
        </div>

        <div class="fc-scene" id="fc-scene">
          <div class="fc-card ${isFlipped ? "is-flipped" : ""}">
            <div class="fc-face fc-front">
              <div class="fc-top">
                <div>
                  ${card.pos ? `<span class="badge">${esc(card.pos)}</span>` : ""}
                  ${(card.tags || []).map((t) => `<span class="badge badge-tag">#${esc(t)}</span>`).join(" ")}
                </div>
                <button type="button" class="btn btn-secondary btn-sm fc-speak-btn">🔊 Nghe (R)</button>
              </div>

              <div class="fc-center">
                <div class="fc-word">${esc(frontMain)}</div>
                ${frontSide === "en" && card.phonetic ? `<div class="fc-ipa">${esc(card.phonetic)}</div>` : ""}
                ${
                  frontSide === "en" && card.contextSentence
                    ? `<div class="fc-context">“${esc(card.contextSentence)}”</div>`
                    : ""
                }
              </div>

              <div class="fc-hint">Nhấn vào thẻ hoặc phím Space để lật xem đáp án</div>
            </div>

            <div class="fc-face fc-back">
              <div class="fc-top">
                <span style="font-weight:700;color:#4f46e5;">${esc(card.word)} ${
                  card.phonetic ? esc(card.phonetic) : ""
                }</span>
                <button type="button" class="btn btn-secondary btn-sm fc-speak-btn">🔊 Nghe</button>
              </div>

              <div class="fc-center" style="overflow-y:auto;">
                <div class="fc-meaning">${esc(backMain)}</div>
                ${exHtml}
                ${card.notes ? `<div style="margin-top:10px;font-size:12px;color:#64748b;">Ghi chú: ${esc(card.notes)}</div>` : ""}
              </div>

              <div class="fc-hint">Đánh giá mức độ ghi nhớ của bạn bên dưới (1–4)</div>
            </div>
          </div>
        </div>

        <div class="sm2-buttons" id="fc-rate-row" style="visibility:${isFlipped ? "visible" : "hidden"}">
          <button type="button" class="rate-btn rate-again" data-rate="1">
            <span>1. Quên</span>
            <small>${esc(intervals[1])}</small>
          </button>
          <button type="button" class="rate-btn rate-hard" data-rate="2">
            <span>2. Khó</span>
            <small>${esc(intervals[2])}</small>
          </button>
          <button type="button" class="rate-btn rate-good" data-rate="3">
            <span>3. Tốt</span>
            <small>${esc(intervals[3])}</small>
          </button>
          <button type="button" class="rate-btn rate-easy" data-rate="4">
            <span>4. Dễ</span>
            <small>${esc(intervals[4])}</small>
          </button>
        </div>
      </div>
    `;

    wrap.querySelector("#fc-scene").addEventListener("click", (e) => {
      if (e.target.closest(".fc-speak-btn")) return;
      toggleFlip();
    });

    wrap.querySelectorAll(".fc-speak-btn").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        playPronunciation(card.word, { audioUrl: card.audioUrl, lang: "en-US" });
      });
    });

    wrap.querySelectorAll(".rate-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const rating = Number(b.dataset.rate);
        handleRate(rating);
      });
    });
  }

  return {
    render,
    destroy: detachKeys
  };
}
