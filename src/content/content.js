(() => {
  if (window.__EN_VI_LINGUA_MOUNTED__) return;
  window.__EN_VI_LINGUA_MOUNTED__ = true;

  const HOST_ID = "en-vi-lingua-shadow-host";
  let hostEl = null;
  let shadow = null;
  let pillEl = null;
  let cardEl = null;

  let currentSelectionText = "";
  let currentContextSentence = "";
  let currentDirection = "auto";
  let currentResult = null;
  let lastAnchorRect = null;
  let isManuallyDragged = false;
  let settingsCache = { autoSelectPopup: true, defaultDirection: "auto", defaultDeckId: "deck-default", autoPlayAudio: false };
  let activeAudio = null;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadSettings() {
    try {
      chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, (res) => {
        if (chrome.runtime.lastError) return;
        if (res?.ok && res.settings) {
          settingsCache = res.settings;
          currentDirection = res.settings.defaultDirection || "auto";
        }
      });
    } catch {
      // extension context invalidated
    }
  }

  loadSettings();

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes.ev_settings?.newValue) {
        settingsCache = { ...settingsCache, ...changes.ev_settings.newValue };
        currentDirection = settingsCache.defaultDirection || "auto";
      }
    });
  }

  function ensureShadowRoot() {
    if (hostEl && document.body?.contains(hostEl)) return shadow;
    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.style.all = "initial";
    hostEl.style.position = "fixed";
    hostEl.style.top = "0";
    hostEl.style.left = "0";
    hostEl.style.width = "0";
    hostEl.style.height = "0";
    hostEl.style.zIndex = "2147483647";
    shadow = hostEl.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      }
      * {
        box-sizing: border-box;
      }
      .ev-pill {
        position: fixed;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-radius: 999px;
        background: linear-gradient(135deg, #4F46E5, #7C3AED);
        color: #FFFFFF;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        border: 1px solid rgba(255,255,255,0.25);
        box-shadow: 0 6px 20px rgba(79, 70, 229, 0.35);
        user-select: none;
        transition: transform 0.12s ease, box-shadow 0.12s ease;
        z-index: 2147483647;
      }
      .ev-pill:hover {
        transform: translateY(-1px);
        box-shadow: 0 8px 24px rgba(79, 70, 229, 0.45);
      }
      .ev-pill-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #38BDF8;
      }
      .ev-card {
        position: fixed;
        width: 390px;
        max-width: calc(100vw - 24px);
        max-height: min(560px, calc(100vh - 24px));
        display: flex;
        flex-direction: column;
        background: #FFFFFF;
        color: #0F172A;
        border: 1px solid #E2E8F0;
        border-radius: 14px;
        box-shadow: 0 18px 45px rgba(15, 23, 42, 0.24);
        overflow: hidden;
        font-size: 13px;
        line-height: 1.5;
        z-index: 2147483647;
        animation: evFadeIn 0.14s ease-out;
      }
      @keyframes evFadeIn {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .ev-header {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 14px;
        background: linear-gradient(135deg, #4F46E5, #6D28D9);
        color: #FFFFFF;
        cursor: grab;
        user-select: none;
      }
      .ev-header:active {
        cursor: grabbing;
      }
      .ev-brand {
        display: flex;
        align-items: center;
        gap: 7px;
        font-weight: 700;
        font-size: 13px;
      }
      .ev-controls {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .ev-select-dir {
        background: rgba(255,255,255,0.16);
        color: #FFFFFF;
        border: 1px solid rgba(255,255,255,0.28);
        border-radius: 7px;
        padding: 3px 7px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        outline: none;
      }
      .ev-select-dir option {
        color: #0F172A;
        background: #FFFFFF;
      }
      .ev-icon-btn {
        background: rgba(255,255,255,0.16);
        color: #FFFFFF;
        border: none;
        width: 24px;
        height: 24px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 14px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .ev-icon-btn:hover {
        background: rgba(255,255,255,0.28);
      }
      .ev-body {
        flex: 1 1 auto;
        min-height: 0;
        padding: 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .ev-loading {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #475569;
        padding: 16px 4px;
      }
      .ev-spinner {
        width: 16px;
        height: 16px;
        border: 2px solid #CBD5E1;
        border-top-color: #4F46E5;
        border-radius: 50%;
        animation: evSpin 0.7s linear infinite;
      }
      @keyframes evSpin {
        to { transform: rotate(360deg); }
      }
      .ev-source-row {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }
      .ev-source-word {
        font-size: 16px;
        font-weight: 700;
        color: #0F172A;
        word-break: break-word;
      }
      .ev-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 3px;
      }
      .ev-ipa {
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 12px;
        color: #4F46E5;
        background: #EEF2FF;
        padding: 1px 7px;
        border-radius: 6px;
      }
      .ev-pos {
        font-size: 11px;
        font-weight: 600;
        color: #0369A1;
        background: #E0F2FE;
        padding: 1px 7px;
        border-radius: 6px;
        text-transform: lowercase;
      }
      .ev-speak-btn {
        border: 1px solid #E2E8F0;
        background: #F8FAFC;
        color: #334155;
        border-radius: 8px;
        padding: 4px 8px;
        font-size: 12px;
        cursor: pointer;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .ev-speak-btn:hover {
        background: #EEF2FF;
        border-color: #C7D2FE;
        color: #4F46E5;
      }
      .ev-trans-box {
        background: #F8FAFC;
        border: 1px solid #E2E8F0;
        border-left: 3px solid #4F46E5;
        border-radius: 8px;
        padding: 10px 12px;
      }
      .ev-trans-main {
        font-size: 15px;
        font-weight: 600;
        color: #1E293B;
        word-break: break-word;
      }
      .ev-section-title {
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #64748B;
        margin-bottom: 4px;
      }
      .ev-dict-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .ev-dict-item {
        font-size: 12px;
        color: #334155;
      }
      .ev-dict-pos {
        font-weight: 700;
        color: #4F46E5;
        margin-right: 4px;
      }
      .ev-ex-item {
        background: #F8FAFC;
        border-radius: 8px;
        padding: 7px 10px;
        font-size: 12px;
        border: 1px solid #F1F5F9;
      }
      .ev-ex-en {
        color: #0F172A;
        font-weight: 500;
      }
      .ev-ex-vi {
        color: #475569;
        margin-top: 2px;
      }
      .ev-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }
      .ev-chip {
        background: #F1F5F9;
        color: #334155;
        border: 1px solid #E2E8F0;
        border-radius: 999px;
        padding: 2px 9px;
        font-size: 11px;
        cursor: pointer;
      }
      .ev-chip:hover {
        background: #EEF2FF;
        color: #4F46E5;
        border-color: #C7D2FE;
      }
      .ev-save-bar {
        flex-shrink: 0;
        border-top: 1px solid #E2E8F0;
        padding: 10px 14px;
        background: #F8FAFC;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .ev-save-row {
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .ev-mini-btn {
        border: 1px solid #CBD5E1;
        background: #FFFFFF;
        color: #4F46E5;
        border-radius: 7px;
        width: 28px;
        height: 28px;
        font-size: 15px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .ev-mini-btn:hover {
        background: #EEF2FF;
        border-color: #4F46E5;
      }
      .ev-quick-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        max-height: 48px;
        overflow-y: auto;
      }
      .ev-tag-pill {
        border: 1px solid #CBD5E1;
        background: #FFFFFF;
        color: #475569;
        border-radius: 999px;
        padding: 1px 7px;
        font-size: 11px;
        cursor: pointer;
      }
      .ev-tag-pill:hover {
        border-color: #4F46E5;
        color: #4F46E5;
      }
      .ev-tag-pill.active {
        background: #EEF2FF;
        border-color: #4F46E5;
        color: #4338CA;
        font-weight: 600;
      }
      .ev-saved-badge {
        font-size: 11px;
        font-weight: 600;
        color: #047857;
        background: #D1FAE5;
        padding: 1px 7px;
        border-radius: 6px;
      }
      .ev-input, .ev-select {
        flex: 1;
        min-width: 0;
        padding: 6px 8px;
        border: 1px solid #CBD5E1;
        border-radius: 7px;
        font-size: 12px;
        background: #FFFFFF;
        color: #0F172A;
        outline: none;
      }
      .ev-input:focus, .ev-select:focus {
        border-color: #4F46E5;
      }
      .ev-btn-primary {
        background: linear-gradient(135deg, #4F46E5, #6D28D9);
        color: #FFFFFF;
        border: none;
        border-radius: 8px;
        padding: 7px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }
      .ev-btn-primary:hover {
        opacity: 0.94;
      }
      .ev-btn-primary.saved {
        background: #10B981;
      }
      .ev-btn-secondary {
        background: #FFFFFF;
        color: #334155;
        border: 1px solid #CBD5E1;
        border-radius: 8px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .ev-btn-secondary:hover {
        background: #F1F5F9;
      }
      .ev-error {
        color: #DC2626;
        background: #FEF2F2;
        border: 1px solid #FECACA;
        border-radius: 8px;
        padding: 8px 10px;
        font-size: 12px;
      }
      .ev-footer-links {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 11px;
        color: #64748B;
      }
      .ev-link-btn {
        background: none;
        border: none;
        color: #4F46E5;
        font-weight: 600;
        font-size: 11px;
        cursor: pointer;
        padding: 0;
      }
      .ev-link-btn:hover {
        text-decoration: underline;
      }
    `;
    shadow.appendChild(style);
    document.body.appendChild(hostEl);
    return shadow;
  }

  function removePill() {
    if (pillEl) {
      pillEl.remove();
      pillEl = null;
    }
  }

  function removeCard() {
    if (cardEl) {
      cardEl.remove();
      cardEl = null;
    }
  }

  function hideAll() {
    removePill();
    removeCard();
  }

  function playAudio(text, audioUrl = "", lang = "en-US") {
    if (activeAudio) {
      try {
        activeAudio.pause();
      } catch {
        // ignore
      }
      activeAudio = null;
    }
    if (audioUrl) {
      try {
        const audio = new Audio(audioUrl);
        activeAudio = audio;
        audio.play().catch(() => speakFallback(text, lang));
        return;
      } catch {
        // fallback below
      }
    }
    speakFallback(text, lang);
  }

  function speakFallback(text, lang = "en-US") {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang.startsWith("vi") ? "vi-VN" : "en-US";
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore
    }
  }

  function clampPosition(x, y, width, height) {
    const pad = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(pad, Math.min(x, vw - width - pad));
    const top = Math.max(pad, Math.min(y, vh - height - pad));
    return { left, top };
  }

  function extractContextSentence(selection) {
    try {
      const node = selection.anchorNode;
      const text = node?.parentElement?.innerText || node?.textContent || "";
      const clean = text.replace(/\s+/g, " ").trim();
      if (!clean || clean.length > 350) return clean.slice(0, 220);
      return clean;
    } catch {
      return "";
    }
  }

  function showPill(rect, text) {
    ensureShadowRoot();
    removePill();

    pillEl = document.createElement("button");
    pillEl.type = "button";
    pillEl.className = "ev-pill";
    pillEl.innerHTML = `<span class="ev-pill-dot"></span><span>Dịch</span>`;

    const pos = clampPosition(rect.right + 6, rect.bottom + 8, 74, 30);
    pillEl.style.left = `${pos.left}px`;
    pillEl.style.top = `${pos.top}px`;

    pillEl.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    pillEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      removePill();
      openTranslationCard(text, rect);
    });

    shadow.appendChild(pillEl);
  }

  function repositionCard() {
    if (!cardEl || isManuallyDragged) return;
    const pad = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const box = cardEl.getBoundingClientRect();
    const width = box.width || 390;
    const height = box.height || 360;

    let desiredLeft = lastAnchorRect ? lastAnchorRect.left : (vw - width) / 2;
    let desiredTop = lastAnchorRect ? lastAnchorRect.bottom + 8 : 80;

    if (lastAnchorRect) {
      const fitsBelow = desiredTop + height <= vh - pad;
      const spaceAbove = lastAnchorRect.top - pad - 8;
      const spaceBelow = vh - pad - (lastAnchorRect.bottom + 8);
      if (!fitsBelow && spaceAbove > spaceBelow) {
        desiredTop = lastAnchorRect.top - height - 8;
      }
    }

    const left = Math.max(pad, Math.min(desiredLeft, vw - width - pad));
    const top = Math.max(pad, Math.min(desiredTop, vh - height - pad));
    cardEl.style.left = `${left}px`;
    cardEl.style.top = `${top}px`;
  }

  function openTranslationCard(text, rect) {
    ensureShadowRoot();
    removePill();
    removeCard();

    currentSelectionText = text;
    lastAnchorRect = rect || null;
    isManuallyDragged = false;

    cardEl = document.createElement("div");
    cardEl.className = "ev-card";

    cardEl.addEventListener("mousedown", (e) => e.stopPropagation());
    cardEl.addEventListener("mouseup", (e) => e.stopPropagation());

    renderLoadingState(text);
    shadow.appendChild(cardEl);
    repositionCard();
    requestAnimationFrame(repositionCard);
    performTranslation(text, currentDirection);
  }

  function renderLoadingState(text) {
    cardEl.innerHTML = `
      <div class="ev-header">
        <div class="ev-brand">En-Vi Lingua</div>
        <div class="ev-controls">
          <select class="ev-select-dir" aria-label="Hướng dịch">
            <option value="auto" ${currentDirection === "auto" ? "selected" : ""}>Tự động</option>
            <option value="en-vi" ${currentDirection === "en-vi" ? "selected" : ""}>Anh → Việt</option>
            <option value="vi-en" ${currentDirection === "vi-en" ? "selected" : ""}>Việt → Anh</option>
          </select>
          <button class="ev-icon-btn ev-close-btn" title="Đóng (Esc)">×</button>
        </div>
      </div>
      <div class="ev-body">
        <div class="ev-source-word">${escapeHtml(text.length > 140 ? text.slice(0, 140) + "…" : text)}</div>
        <div class="ev-loading">
          <div class="ev-spinner"></div>
          <span>Đang dịch và tra từ điển…</span>
        </div>
      </div>
    `;
    bindHeaderEvents();
    requestAnimationFrame(repositionCard);
  }

  function bindHeaderEvents() {
    const header = cardEl.querySelector(".ev-header");
    const closeBtn = cardEl.querySelector(".ev-close-btn");
    const dirSelect = cardEl.querySelector(".ev-select-dir");
    closeBtn?.addEventListener("click", removeCard);
    dirSelect?.addEventListener("change", (e) => {
      currentDirection = e.target.value;
      renderLoadingState(currentSelectionText);
      performTranslation(currentSelectionText, currentDirection);
    });

    header?.addEventListener("mousedown", (e) => {
      if (e.target.closest("button, select, option")) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const rect = cardEl.getBoundingClientRect();
      const origLeft = rect.left;
      const origTop = rect.top;

      const onMove = (mv) => {
        isManuallyDragged = true;
        const dx = mv.clientX - startX;
        const dy = mv.clientY - startY;
        const pos = clampPosition(origLeft + dx, origTop + dy, rect.width, rect.height);
        cardEl.style.left = `${pos.left}px`;
        cardEl.style.top = `${pos.top}px`;
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  function performTranslation(text, direction) {
    chrome.runtime.sendMessage({ type: "TRANSLATE", text, direction }, (res) => {
      if (chrome.runtime.lastError) {
        renderError("Không thể kết nối tiện ích. Hãy tải lại trang web.");
        return;
      }
      if (!res?.ok) {
        renderError(res?.error || "Dịch thất bại. Vui lòng thử lại.");
        return;
      }
      currentResult = res.result;
      chrome.runtime.sendMessage({ type: "GET_STATE" }, (stateRes) => {
        const state = stateRes?.ok ? stateRes.state : { decks: [{ id: "deck-default", name: "Mặc định" }], cards: [], settings: {} };
        renderResultCard(currentResult, state);
        if (settingsCache.autoPlayAudio && currentResult.sourceLang === "en" && !currentResult.isSentence) {
          playAudio(currentResult.sourceText, currentResult.audioUrl, "en-US");
        }
      });
    });
  }

  function renderError(message) {
    if (!cardEl) return;
    const body = cardEl.querySelector(".ev-body");
    if (body) {
      body.innerHTML = `<div class="ev-error">${escapeHtml(message)}</div>`;
      requestAnimationFrame(repositionCard);
    }
  }

  function parseTagInputList(raw) {
    return Array.from(
      new Set(
        String(raw || "")
          .split(/[,;\s]+/)
          .map((t) => t.trim().toLowerCase().replace(/^#/, ""))
          .filter(Boolean)
      )
    );
  }

  function renderResultCard(result, state) {
    if (!cardEl) return;

    const decks = state.decks?.length ? state.decks : [{ id: "deck-default", name: "Mặc định" }];
    const cards = state.cards || [];
    const defaultDeckId = state.settings?.defaultDeckId || "deck-default";

    const englishText = result.sourceLang === "en" ? result.sourceText : result.translatedText;
    const vietnameseText = result.sourceLang === "en" ? result.translatedText : result.sourceText;
    const speakText = result.sourceLang === "en" ? result.sourceText : result.translatedText;
    const speakLang = "en-US";

    const existingCard = cards.find((c) => c.word.trim().toLowerCase() === englishText.trim().toLowerCase());
    const initialDeckId = existingCard?.deckId || defaultDeckId;
    const initialTags = existingCard?.tags || [];

    // Collect available tags sorted by frequency
    const tagCounts = new Map();
    for (const t of state.settings?.customTags || []) tagCounts.set(t, 0);
    for (const c of cards) {
      for (const t of c.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }
    const availableTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([name]) => name);

    const dictHtml =
      result.dictEntries?.length > 0
        ? `<div>
            <div class="ev-section-title">Nghĩa theo từ loại</div>
            <div class="ev-dict-list">
              ${result.dictEntries
                .map(
                  (d) =>
                    `<div class="ev-dict-item"><span class="ev-dict-pos">${escapeHtml(d.pos || "khác")}:</span>${escapeHtml(
                      d.terms.join(", ")
                    )}</div>`
                )
                .join("")}
            </div>
          </div>`
        : "";

    const examplesHtml =
      result.examples?.length > 0
        ? `<div>
            <div class="ev-section-title">Câu ví dụ</div>
            <div class="ev-dict-list">
              ${result.examples
                .slice(0, 2)
                .map(
                  (ex) => `
                  <div class="ev-ex-item">
                    <div class="ev-ex-en">• ${escapeHtml(ex.en)}</div>
                    ${ex.vi ? `<div class="ev-ex-vi">${escapeHtml(ex.vi)}</div>` : ""}
                  </div>`
                )
                .join("")}
            </div>
          </div>`
        : "";

    const synonymsHtml =
      result.synonyms?.length > 0
        ? `<div>
            <div class="ev-section-title">Từ đồng nghĩa</div>
            <div class="ev-chips">
              ${result.synonyms
                .slice(0, 6)
                .map((s) => `<button type="button" class="ev-chip" data-word="${escapeHtml(s)}">${escapeHtml(s)}</button>`)
                .join("")}
            </div>
          </div>`
        : "";

    const deckOptions = decks
      .map(
        (d) =>
          `<option value="${escapeHtml(d.id)}" ${d.id === initialDeckId ? "selected" : ""}>${escapeHtml(d.name)}</option>`
      )
      .join("");

    const quickTagsHtml =
      availableTags.length > 0
        ? `<div class="ev-quick-tags" id="ev-quick-tags">
            ${availableTags
              .map(
                (t) =>
                  `<button type="button" class="ev-tag-pill ${
                    initialTags.includes(t) ? "active" : ""
                  }" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`
              )
              .join("")}
          </div>`
        : "";

    cardEl.innerHTML = `
      <div class="ev-header">
        <div class="ev-brand">En-Vi Lingua</div>
        <div class="ev-controls">
          <select class="ev-select-dir" aria-label="Hướng dịch">
            <option value="auto" ${currentDirection === "auto" ? "selected" : ""}>Tự động</option>
            <option value="en-vi" ${currentDirection === "en-vi" ? "selected" : ""}>Anh → Việt</option>
            <option value="vi-en" ${currentDirection === "vi-en" ? "selected" : ""}>Việt → Anh</option>
          </select>
          <button class="ev-icon-btn ev-close-btn" title="Đóng (Esc)">×</button>
        </div>
      </div>

      <div class="ev-body">
        <div class="ev-source-row">
          <div>
            <div class="ev-source-word">${escapeHtml(result.sourceText)}</div>
            <div class="ev-meta">
              ${result.phonetic ? `<span class="ev-ipa">${escapeHtml(result.phonetic)}</span>` : ""}
              ${result.pos ? `<span class="ev-pos">${escapeHtml(result.pos)}</span>` : ""}
              <span class="ev-pos">${result.sourceLang.toUpperCase()} → ${result.targetLang.toUpperCase()}</span>
              ${existingCard ? `<span class="ev-saved-badge">✓ Đã có trong sổ</span>` : ""}
            </div>
          </div>
          <button type="button" class="ev-speak-btn" id="ev-speak-main" title="Nghe phát âm">🔊 Nghe</button>
        </div>

        <div class="ev-trans-box">
          <div class="ev-trans-main">${escapeHtml(result.translatedText)}</div>
        </div>

        ${dictHtml}
        ${examplesHtml}
        ${synonymsHtml}
      </div>

      <div class="ev-save-bar">
        <div class="ev-save-row">
          <select class="ev-select" id="ev-deck-select" title="Chọn bộ từ vựng">${deckOptions}</select>
          <button type="button" class="ev-mini-btn" id="ev-add-deck-btn" title="Tạo bộ từ mới">+</button>
          <input class="ev-input" id="ev-tags-input" type="text" value="${escapeHtml(
            initialTags.join(", ")
          )}" placeholder="Nhãn (vd: work, ielts)" />
        </div>
        ${quickTagsHtml}
        <div class="ev-save-row">
          <button type="button" class="ev-btn-primary" id="ev-save-btn" style="flex:1">${
            existingCard ? "Cập nhật từ trong sổ" : "Lưu vào sổ tay"
          }</button>
          <button type="button" class="ev-btn-secondary" id="ev-copy-btn" title="Sao chép bản dịch">Sao chép</button>
        </div>
        <div class="ev-footer-links">
          <span>${result.isSentence ? "Cụm từ / Cả câu" : "Từ vựng"}</span>
          <button type="button" class="ev-link-btn" id="ev-open-studio">Quản lý bộ &amp; nhãn →</button>
        </div>
      </div>
    `;

    bindHeaderEvents();
    requestAnimationFrame(repositionCard);

    const tagsInput = cardEl.querySelector("#ev-tags-input");
    const syncTagPills = () => {
      const current = new Set(parseTagInputList(tagsInput?.value || ""));
      cardEl.querySelectorAll(".ev-tag-pill").forEach((pill) => {
        pill.classList.toggle("active", current.has(pill.dataset.tag));
      });
    };

    tagsInput?.addEventListener("input", syncTagPills);

    cardEl.querySelectorAll(".ev-tag-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const tag = pill.dataset.tag;
        const list = parseTagInputList(tagsInput.value);
        const idx = list.indexOf(tag);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(tag);
        tagsInput.value = list.join(", ");
        syncTagPills();
      });
    });

    cardEl.querySelector("#ev-add-deck-btn")?.addEventListener("click", () => {
      const name = prompt("Nhập tên bộ từ vựng mới:");
      if (!name || !name.trim()) return;
      chrome.runtime.sendMessage({ type: "CREATE_DECK", payload: { name: name.trim() } }, (res) => {
        if (res?.ok && res.deck) {
          const sel = cardEl.querySelector("#ev-deck-select");
          if (sel) {
            const opt = document.createElement("option");
            opt.value = res.deck.id;
            opt.textContent = res.deck.name;
            opt.selected = true;
            sel.appendChild(opt);
          }
        }
      });
    });

    cardEl.querySelector("#ev-speak-main")?.addEventListener("click", () => {
      playAudio(speakText, result.audioUrl, speakLang);
    });

    cardEl.querySelectorAll(".ev-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const w = chip.getAttribute("data-word");
        if (w) {
          currentSelectionText = w;
          currentDirection = "en-vi";
          renderLoadingState(w);
          performTranslation(w, "en-vi");
        }
      });
    });

    cardEl.querySelector("#ev-copy-btn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(result.translatedText);
        btn.textContent = "Đã chép ✓";
        setTimeout(() => {
          btn.textContent = "Sao chép";
        }, 1400);
      } catch {
        // ignore
      }
    });

    cardEl.querySelector("#ev-open-studio")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_DASHBOARD", hash: "vocab" });
    });

    cardEl.querySelector("#ev-save-btn")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const deckId = cardEl.querySelector("#ev-deck-select")?.value || "deck-default";
      const tagsRaw = cardEl.querySelector("#ev-tags-input")?.value || "";
      const extraMeaning =
        result.dictEntries?.length > 0 && result.sourceLang === "en"
          ? result.dictEntries
              .slice(0, 2)
              .map((d) => d.terms.slice(0, 3).join(", "))
              .join("; ")
          : "";

      const payload = {
        word: englishText,
        meaning: extraMeaning && extraMeaning !== vietnameseText ? `${vietnameseText} (${extraMeaning})` : vietnameseText,
        phonetic: result.phonetic || "",
        audioUrl: result.audioUrl || "",
        pos: result.pos || (result.isSentence ? "sentence" : ""),
        deckId,
        tags: tagsRaw,
        examples: result.examples || [],
        sourceUrl: window.location.href,
        contextSentence: currentContextSentence
      };

      chrome.runtime.sendMessage({ type: "SAVE_CARD", payload }, (saveRes) => {
        if (saveRes?.ok) {
          btn.textContent = saveRes.isUpdate ? "Đã cập nhật ✓" : "Đã lưu ✓";
          btn.classList.add("saved");
        }
      });
    });
  }

  document.addEventListener("mouseup", (e) => {
    if (hostEl && e.composedPath().includes(hostEl)) return;

    setTimeout(() => {
      const selection = window.getSelection();
      const text = selection ? selection.toString().trim() : "";

      if (!text || text.length > 1500) {
        removePill();
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA") {
        removePill();
        return;
      }

      if (!settingsCache.autoSelectPopup) return;

      if (selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect && (rect.width > 0 || rect.height > 0)) {
          currentContextSentence = extractContextSentence(selection);
          showPill(rect, text);
        }
      }
    }, 10);
  });

  document.addEventListener("mousedown", (e) => {
    if (hostEl && e.composedPath().includes(hostEl)) return;
    hideAll();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideAll();
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "TRANSLATE_FROM_CONTEXT_MENU" && msg.text) {
      const sel = window.getSelection();
      let rect = null;
      if (sel && sel.rangeCount > 0) {
        rect = sel.getRangeAt(0).getBoundingClientRect();
        currentContextSentence = extractContextSentence(sel);
      }
      openTranslationCard(msg.text, rect);
    }
  });
})();
