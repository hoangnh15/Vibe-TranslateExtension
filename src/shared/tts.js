/**
 * Text-to-Speech & Pronunciation Audio Helper
 * Tries Dictionary MP3 URL first, falls back to Web Speech API (speechSynthesis).
 */

let currentAudio = null;

export function speakViaWebSpeech(text, lang = "en-US") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  const clean = (text || "").trim();
  if (!clean) return false;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = lang.startsWith("vi") ? "vi-VN" : "en-US";
    utter.rate = 0.95;

    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      const prefix = utter.lang.slice(0, 2).toLowerCase();
      const preferred =
        voices.find((v) => v.lang.toLowerCase() === utter.lang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
      if (preferred) utter.voice = preferred;
    }

    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export async function playPronunciation(text, options = {}) {
  const { audioUrl = "", lang = "en-US" } = options;

  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }

  if (audioUrl && typeof Audio !== "undefined") {
    try {
      const audio = new Audio(audioUrl);
      currentAudio = audio;
      await audio.play();
      return true;
    } catch {
      // Fall back to Web Speech API if MP3 fails or is blocked by CSP on some pages
    }
  }

  return speakViaWebSpeech(text, lang);
}
