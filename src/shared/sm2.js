/**
 * SM-2 Spaced Repetition Engine for En-Vi Lingua.
 * Ratings:
 *  1 = Again (Quên)
 *  2 = Hard  (Khó)
 *  3 = Good  (Tốt)
 *  4 = Easy  (Dễ)
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const TEN_MIN_MS = 10 * 60 * 1000;

export const RATINGS = {
  AGAIN: 1,
  HARD: 2,
  GOOD: 3,
  EASY: 4
};

const QUALITY_MAP = {
  1: 1,
  2: 3,
  3: 4,
  4: 5
};

/**
 * Create default SM-2 scheduling fields for a new vocabulary card.
 * @param {number} [now]
 */
export function createDefaultSrs(now = Date.now()) {
  return {
    repetitions: 0,
    interval: 0, // days
    easeFactor: 2.5,
    lapses: 0,
    nextReviewAt: now,
    lastReviewedAt: null
  };
}

/**
 * Compute updated SRS state for a card given a rating (1..4).
 * Pure function — returns a new SRS object without mutating input.
 * @param {object} card
 * @param {number} rating 1..4
 * @param {number} [now]
 */
export function calculateNextReview(card, rating, now = Date.now()) {
  const prevReps = Number.isFinite(card?.repetitions) ? card.repetitions : 0;
  const prevInterval = Number.isFinite(card?.interval) ? card.interval : 0;
  const prevEf = Number.isFinite(card?.easeFactor) ? card.easeFactor : 2.5;
  const prevLapses = Number.isFinite(card?.lapses) ? card.lapses : 0;

  const q = QUALITY_MAP[rating] ?? 4;
  let easeFactor = prevEf + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  easeFactor = Math.max(1.3, Number(easeFactor.toFixed(2)));

  let repetitions = prevReps;
  let interval = prevInterval;
  let lapses = prevLapses;
  let nextReviewAt;

  if (rating === RATINGS.AGAIN) {
    repetitions = 0;
    interval = 0;
    lapses = prevLapses + 1;
    nextReviewAt = now + TEN_MIN_MS;
  } else {
    if (rating === RATINGS.HARD) {
      if (prevReps === 0) interval = 1;
      else if (prevReps === 1) interval = 3;
      else interval = Math.max(prevInterval + 1, Math.round(prevInterval * 1.2));
      repetitions = prevReps + 1;
    } else if (rating === RATINGS.GOOD) {
      if (prevReps === 0) interval = 1;
      else if (prevReps === 1) interval = 6;
      else interval = Math.max(prevInterval + 1, Math.round(prevInterval * easeFactor));
      repetitions = prevReps + 1;
    } else {
      // EASY
      if (prevReps === 0) interval = 4;
      else if (prevReps === 1) interval = 8;
      else interval = Math.max(prevInterval + 2, Math.round(prevInterval * easeFactor * 1.3));
      repetitions = prevReps + 1;
    }
    nextReviewAt = now + interval * DAY_MS;
  }

  return {
    repetitions,
    interval,
    easeFactor,
    lapses,
    nextReviewAt,
    lastReviewedAt: now
  };
}

/**
 * Format duration until next review in Vietnamese.
 * @param {number} intervalDays
 * @param {number} rating
 */
export function formatIntervalLabel(intervalDays, rating) {
  if (rating === RATINGS.AGAIN || intervalDays === 0) {
    return "10 phút";
  }
  if (intervalDays === 1) return "1 ngày";
  if (intervalDays < 7) return `${intervalDays} ngày`;
  if (intervalDays < 30) {
    const weeks = Math.round(intervalDays / 7);
    return weeks === 1 ? "1 tuần" : `${weeks} tuần`;
  }
  if (intervalDays < 365) {
    const months = Math.round(intervalDays / 30);
    return months === 1 ? "1 tháng" : `${months} tháng`;
  }
  const years = (intervalDays / 365).toFixed(1).replace(/\.0$/, "");
  return `${years} năm`;
}

/**
 * Preview next interval labels for all 4 rating buttons.
 * @param {object} card
 * @param {number} [now]
 */
export function previewIntervals(card, now = Date.now()) {
  return {
    [RATINGS.AGAIN]: formatIntervalLabel(calculateNextReview(card, RATINGS.AGAIN, now).interval, RATINGS.AGAIN),
    [RATINGS.HARD]: formatIntervalLabel(calculateNextReview(card, RATINGS.HARD, now).interval, RATINGS.HARD),
    [RATINGS.GOOD]: formatIntervalLabel(calculateNextReview(card, RATINGS.GOOD, now).interval, RATINGS.GOOD),
    [RATINGS.EASY]: formatIntervalLabel(calculateNextReview(card, RATINGS.EASY, now).interval, RATINGS.EASY)
  };
}

/**
 * Check if a card is due for review.
 * @param {object} card
 * @param {number} [now]
 */
export function isCardDue(card, now = Date.now()) {
  if (!card) return false;
  if (!card.nextReviewAt) return true;
  return card.nextReviewAt <= now;
}

/**
 * Derive mastery level of a card.
 * @param {object} card
 * @returns {'new' | 'learning' | 'mastered'}
 */
export function getCardMastery(card) {
  if (!card || (!card.lastReviewedAt && (card.repetitions || 0) === 0)) {
    return "new";
  }
  if ((card.repetitions || 0) >= 3 && (card.interval || 0) >= 14) {
    return "mastered";
  }
  return "learning";
}
