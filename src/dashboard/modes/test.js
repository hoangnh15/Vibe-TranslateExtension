import { RATINGS } from "../../shared/sm2.js";
import { filterCards, recordCardReview } from "../../shared/storage.js";
import { generateQuizQuestions, isTypedAnswerCorrect } from "../../shared/study-helpers.js";
import { playPronunciation } from "../../shared/tts.js";

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function createTestController(container, { getState, onStateUpdated }) {
  let deckId = "all";
  let tag = "all";
  let quizMode = "mixed";
  let questionCount = 10;
  let syncSm2 = true;

  let phase = "setup"; // 'setup' | 'active' | 'summary'
  let questions = [];
  let currentIndex = 0;
  let results = [];
  let answeredCurrent = false;
  let hintLevel = 0;

  function render() {
    if (phase === "active") {
      renderQuestion();
      return;
    }
    if (phase === "summary") {
      renderSummary();
      return;
    }
    renderSetup();
  }

  function renderSetup() {
    const state = getState();
    const allTags = Array.from(new Set(state.cards.flatMap((c) => c.tags || []))).sort();
    const pool = filterCards(state.cards, { deckId, tag });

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
          <h1 class="page-title">Test — Kiểm tra tổng hợp</h1>
          <p class="page-sub">Luyện tập trắc nghiệm, gõ từ chính tả và nghe hiểu để ghi nhớ sâu.</p>
        </div>
      </div>

      <div class="card quiz-box">
        <h3 style="margin-top:0;">Thiết lập bài kiểm tra</h3>

        <div class="form-group">
          <label>Bộ từ vựng</label>
          <select class="select" id="test-deck">${deckOpts}</select>
        </div>

        <div class="form-group">
          <label>Phân loại theo nhãn (Tag)</label>
          <select class="select" id="test-tag">${tagOpts}</select>
        </div>

        <div class="form-group">
          <label>Dạng câu hỏi</label>
          <select class="select" id="test-mode">
            <option value="mixed" ${quizMode === "mixed" ? "selected" : ""}>Hỗn hợp (Trắc nghiệm + Gõ từ + Nghe)</option>
            <option value="mc-en-vi" ${quizMode === "mc-en-vi" ? "selected" : ""}>Trắc nghiệm: Anh → Việt</option>
            <option value="mc-vi-en" ${quizMode === "mc-vi-en" ? "selected" : ""}>Trắc nghiệm: Việt → Anh</option>
            <option value="typing" ${quizMode === "typing" ? "selected" : ""}>Gõ từ tiếng Anh theo nghĩa</option>
            <option value="listening" ${quizMode === "listening" ? "selected" : ""}>Nghe phát âm &amp; gõ từ</option>
          </select>
        </div>

        <div class="form-group">
          <label>Số lượng câu hỏi (Hiện có ${pool.length} từ phù hợp)</label>
          <select class="select" id="test-count">
            <option value="5" ${questionCount === 5 ? "selected" : ""}>5 câu</option>
            <option value="10" ${questionCount === 10 ? "selected" : ""}>10 câu</option>
            <option value="15" ${questionCount === 15 ? "selected" : ""}>15 câu</option>
            <option value="999" ${questionCount === 999 ? "selected" : ""}>Tất cả (${pool.length} câu)</option>
          </select>
        </div>

        <label style="display:flex;align-items:center;gap:8px;margin:14px 0 18px;cursor:pointer;">
          <input type="checkbox" id="test-sync-sm2" ${syncSm2 ? "checked" : ""} />
          <span>Tự động cập nhật lịch ôn giãn cách (SM-2) theo kết quả bài Test</span>
        </label>

        <button class="btn btn-primary" id="test-start-btn" ${pool.length === 0 ? "disabled" : ""}>
          Bắt đầu làm bài
        </button>
      </div>
    `;

    container.querySelector("#test-deck").addEventListener("change", (e) => {
      deckId = e.target.value;
      renderSetup();
    });
    container.querySelector("#test-tag").addEventListener("change", (e) => {
      tag = e.target.value;
      renderSetup();
    });
    container.querySelector("#test-mode").addEventListener("change", (e) => {
      quizMode = e.target.value;
    });
    container.querySelector("#test-count").addEventListener("change", (e) => {
      questionCount = Number(e.target.value);
    });
    container.querySelector("#test-sync-sm2").addEventListener("change", (e) => {
      syncSm2 = e.target.checked;
    });
    container.querySelector("#test-start-btn").addEventListener("click", () => {
      startQuiz(pool);
    });
  }

  function startQuiz(poolCards) {
    const state = getState();
    questions = generateQuizQuestions(poolCards, state.cards, {
      mode: quizMode,
      count: questionCount
    });
    currentIndex = 0;
    results = [];
    answeredCurrent = false;
    hintLevel = 0;
    phase = "active";
    renderQuestion();
  }

  function getHintText(word, level) {
    const chars = word.split("");
    return chars
      .map((ch, i) => {
        if (ch === " " || ch === "-") return ch;
        if (i < level) return ch;
        return "_";
      })
      .join(" ");
  }

  async function submitAnswer(userAnswer, isCorrect) {
    if (answeredCurrent) return;
    answeredCurrent = true;
    const q = questions[currentIndex];

    results.push({
      question: q,
      userAnswer,
      isCorrect
    });

    if (syncSm2) {
      await recordCardReview(q.card.id, isCorrect ? RATINGS.GOOD : RATINGS.AGAIN);
      await onStateUpdated();
    }

    const feedbackEl = container.querySelector("#quiz-feedback");
    const nextBtn = container.querySelector("#quiz-next-btn");
    if (feedbackEl) {
      feedbackEl.innerHTML = isCorrect
        ? `<div style="padding:12px;border-radius:10px;background:#d1fae5;color:#065f46;font-weight:700;">
             ✅ Chính xác! ${esc(q.card.word)} ${q.card.phonetic ? esc(q.card.phonetic) : ""} — ${esc(q.card.meaning)}
           </div>`
        : `<div style="padding:12px;border-radius:10px;background:#fee2e2;color:#991b1b;font-weight:700;">
             ❌ Chưa đúng. Đáp án đúng: <u>${esc(q.correctAnswer)}</u> (${esc(q.card.word)} — ${esc(q.card.meaning)})
           </div>`;
    }
    if (nextBtn) {
      nextBtn.classList.remove("hidden");
      nextBtn.style.display = "inline-flex";
      nextBtn.focus();
    }
  }

  function renderQuestion() {
    if (currentIndex >= questions.length) {
      phase = "summary";
      renderSummary();
      return;
    }

    const q = questions[currentIndex];
    answeredCurrent = false;
    hintLevel = 0;
    const pct = Math.round((currentIndex / questions.length) * 100);

    const typeLabels = {
      "mc-en-vi": "Trắc nghiệm Anh → Việt",
      "mc-vi-en": "Trắc nghiệm Việt → Anh",
      typing: "Gõ từ tiếng Anh",
      listening: "Nghe & Gõ từ"
    };

    const isMultipleChoice = q.type === "mc-en-vi" || q.type === "mc-vi-en";

    const bodyHtml = isMultipleChoice
      ? `<div class="quiz-options">
          ${q.options
            .map(
              (opt, i) => `
              <button type="button" class="quiz-opt" data-idx="${i}">
                <span style="color:#64748b;margin-right:6px;">${i + 1}.</span>${esc(opt.label)}
              </button>`
            )
            .join("")}
        </div>`
      : `<div style="margin-top:16px;">
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="text" class="input" id="quiz-type-input" style="flex:1;font-size:16px;" placeholder="Gõ từ tiếng Anh…" autocomplete="off" />
            <button type="button" class="btn btn-secondary" id="quiz-hint-btn">Gợi ý</button>
            <button type="button" class="btn btn-primary" id="quiz-submit-btn">Kiểm tra</button>
          </div>
          <div id="quiz-hint-text" style="margin-top:8px;font-family:monospace;font-size:15px;color:#4f46e5;"></div>
        </div>`;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Đang kiểm tra (${currentIndex + 1} / ${questions.length})</h1>
          <p class="page-sub">${typeLabels[q.type] || ""}</p>
        </div>
        <button class="btn btn-secondary" id="quiz-quit-btn">Thoát bài Test</button>
      </div>

      <div class="card quiz-box">
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;">
          <span class="badge">${typeLabels[q.type]}</span>
          ${
            q.type !== "mc-vi-en"
              ? `<button type="button" class="btn btn-secondary btn-sm" id="quiz-speak-btn">🔊 Nghe phát âm</button>`
              : ""
          }
        </div>

        <div style="margin-top:14px;">
          <div style="font-size:24px;font-weight:800;">${esc(q.prompt)}</div>
          ${q.subPrompt ? `<div style="color:#64748b;margin-top:4px;">${esc(q.subPrompt)}</div>` : ""}
        </div>

        ${bodyHtml}

        <div id="quiz-feedback" style="margin-top:16px;"></div>

        <div style="margin-top:14px;display:flex;justify-content:flex-end;">
          <button type="button" class="btn btn-primary" id="quiz-next-btn" style="display:none;">
            ${currentIndex + 1 === questions.length ? "Xem kết quả →" : "Câu tiếp theo →"}
          </button>
        </div>
      </div>
    `;

    if (q.type === "listening") {
      playPronunciation(q.card.word, { audioUrl: q.card.audioUrl, lang: "en-US" });
    }

    container.querySelector("#quiz-quit-btn")?.addEventListener("click", () => {
      phase = "setup";
      renderSetup();
    });

    container.querySelector("#quiz-speak-btn")?.addEventListener("click", () => {
      playPronunciation(q.card.word, { audioUrl: q.card.audioUrl, lang: "en-US" });
    });

    container.querySelector("#quiz-next-btn")?.addEventListener("click", () => {
      currentIndex++;
      renderQuestion();
    });

    if (isMultipleChoice) {
      const optBtns = container.querySelectorAll(".quiz-opt");
      optBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          if (answeredCurrent) return;
          const idx = Number(btn.dataset.idx);
          const chosen = q.options[idx];
          optBtns.forEach((b, i) => {
            b.disabled = true;
            if (q.options[i].isCorrect) b.classList.add("correct");
          });
          if (!chosen.isCorrect) btn.classList.add("incorrect");
          submitAnswer(chosen.label, chosen.isCorrect);
        });
      });
    } else {
      const inputEl = container.querySelector("#quiz-type-input");
      const submitBtn = container.querySelector("#quiz-submit-btn");
      const hintBtn = container.querySelector("#quiz-hint-btn");
      const hintText = container.querySelector("#quiz-hint-text");

      hintBtn?.addEventListener("click", () => {
        hintLevel++;
        hintText.textContent = getHintText(q.correctAnswer, hintLevel);
        inputEl?.focus();
      });

      const handleCheck = () => {
        if (answeredCurrent) return;
        const val = inputEl.value;
        const ok = isTypedAnswerCorrect(val, q.correctAnswer);
        inputEl.disabled = true;
        submitBtn.disabled = true;
        submitAnswer(val, ok);
      };

      submitBtn?.addEventListener("click", handleCheck);
      inputEl?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (!answeredCurrent) handleCheck();
          else {
            currentIndex++;
            renderQuestion();
          }
        }
      });
      inputEl?.focus();
    }
  }

  function renderSummary() {
    const correctCount = results.filter((r) => r.isCorrect).length;
    const total = results.length;
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const wrongCards = results.filter((r) => !r.isCorrect).map((r) => r.question.card);

    const rowsHtml = results
      .map(
        (r) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:${
          r.isCorrect ? "#ecfdf5" : "#fef2f2"
        };margin-bottom:8px;">
          <div>
            <strong>${esc(r.question.card.word)}</strong>
            <span style="color:#475569;"> — ${esc(r.question.card.meaning)}</span>
            ${
              !r.isCorrect
                ? `<div style="font-size:12px;color:#b91c1c;">Bạn trả lời: ${esc(r.userAnswer || "(bỏ trống)")}</div>`
                : ""
            }
          </div>
          <span>${r.isCorrect ? "✅" : "❌"}</span>
        </div>`
      )
      .join("");

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Kết quả bài kiểm tra</h1>
          <p class="page-sub">Tổng kết độ chính xác và các từ cần ôn lại.</p>
        </div>
      </div>

      <div class="card quiz-box">
        <div style="text-align:center;margin-bottom:20px;">
          <div style="font-size:42px;font-weight:800;color:#4f46e5;">${pct}%</div>
          <div style="font-size:15px;font-weight:600;">Đúng ${correctCount} / ${total} câu</div>
        </div>

        <div>${rowsHtml}</div>

        <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;">
          ${
            wrongCards.length > 0
              ? `<button class="btn btn-primary" id="test-retry-wrong">Ôn lại ${wrongCards.length} từ sai</button>`
              : ""
          }
          <button class="btn btn-secondary" id="test-new-btn">Làm bài kiểm tra mới</button>
        </div>
      </div>
    `;

    container.querySelector("#test-retry-wrong")?.addEventListener("click", () => {
      startQuiz(wrongCards);
    });
    container.querySelector("#test-new-btn")?.addEventListener("click", () => {
      phase = "setup";
      renderSetup();
    });
  }

  return {
    render,
    destroy: () => {}
  };
}
