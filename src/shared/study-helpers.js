/**
 * Pure helpers for Flashcard queues, Match Word pairs, and Test/Quiz generation.
 */

export function shuffleArray(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Pick pairs for Match Word game.
 */
export function buildMatchRound(cards, pairCount = 6, rng = Math.random) {
  const valid = (cards || []).filter((c) => c.word && c.meaning);
  const selected = shuffleArray(valid, rng).slice(0, Math.min(pairCount, valid.length));

  const leftTiles = shuffleArray(
    selected.map((c) => ({
      pairId: c.id,
      side: "en",
      text: c.word,
      sub: c.phonetic || "",
      audioUrl: c.audioUrl || ""
    })),
    rng
  );

  const rightTiles = shuffleArray(
    selected.map((c) => ({
      pairId: c.id,
      side: "vi",
      text: c.meaning,
      sub: c.pos || ""
    })),
    rng
  );

  return { pairs: selected, leftTiles, rightTiles };
}

/**
 * Generate quiz questions of type:
 * - 'mc-en-vi': Multiple choice English -> Vietnamese
 * - 'mc-vi-en': Multiple choice Vietnamese -> English
 * - 'typing': Type English word from Vietnamese meaning
 * - 'listening': Listen to English pronunciation and type word
 * - 'mixed': Rotates across all 4 types
 */
export function generateQuizQuestions(poolCards, allCards, options = {}) {
  const {
    mode = "mixed",
    count = 10,
    rng = Math.random
  } = options;

  const validPool = (poolCards || []).filter((c) => c.word && c.meaning);
  const distractorSource = (allCards && allCards.length >= 4 ? allCards : validPool).filter(
    (c) => c.word && c.meaning
  );

  const chosen = shuffleArray(validPool, rng).slice(0, Math.min(count, validPool.length));
  const mixedTypes = ["mc-en-vi", "mc-vi-en", "typing", "listening"];

  return chosen.map((card, index) => {
    const qType = mode === "mixed" ? mixedTypes[index % mixedTypes.length] : mode;

    // If pool has fewer than 2 items for multiple choice, fall back to typing
    const effectiveType =
      (qType === "mc-en-vi" || qType === "mc-vi-en") && distractorSource.length < 2
        ? "typing"
        : qType;

    if (effectiveType === "mc-en-vi" || effectiveType === "mc-vi-en") {
      const others = shuffleArray(
        distractorSource.filter((c) => c.id !== card.id),
        rng
      ).slice(0, 3);

      const optionsList = shuffleArray(
        [card, ...others].map((c) => ({
          id: c.id,
          label: effectiveType === "mc-en-vi" ? c.meaning : c.word,
          isCorrect: c.id === card.id
        })),
        rng
      );

      return {
        card,
        type: effectiveType,
        prompt: effectiveType === "mc-en-vi" ? card.word : card.meaning,
        subPrompt: effectiveType === "mc-en-vi" ? card.phonetic || card.pos : card.pos || "",
        correctAnswer: effectiveType === "mc-en-vi" ? card.meaning : card.word,
        options: optionsList
      };
    }

    return {
      card,
      type: effectiveType, // 'typing' or 'listening'
      prompt: effectiveType === "listening" ? "Nghe phát âm và gõ lại từ tiếng Anh" : card.meaning,
      subPrompt: card.pos ? `Từ loại: ${card.pos}` : "",
      correctAnswer: card.word,
      options: []
    };
  });
}

/**
 * Normalize user typed answer for fair grading.
 */
export function isTypedAnswerCorrect(userInput, expectedWord) {
  const norm = (s) =>
    String(s || "")
      .trim()
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, " ");
  return norm(userInput) === norm(expectedWord);
}
