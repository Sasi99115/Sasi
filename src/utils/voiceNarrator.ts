export type VoiceLanguage = 'en-IN' | 'hi-IN' | 'te-IN';

export interface SpeakVoiceResult {
  started: boolean;
  voiceMatched: boolean;
  resolvedLang: string;
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

let activeUtterance: SpeechSynthesisUtterance | null = null;

export function stopVoice(): void {
  if (!isSpeechSupported()) return;
  activeUtterance = null;
  window.speechSynthesis.cancel();
}

export function findVoiceForLanguage(lang: VoiceLanguage): {
  voice: SpeechSynthesisVoice | null;
  matchedRequestedLanguage: boolean;
} {
  if (!isSpeechSupported()) {
    return { voice: null, matchedRequestedLanguage: false };
  }
  const voices = window.speechSynthesis.getVoices();
  const targetLower = lang.toLowerCase();
  const prefix = targetLower.split('-')[0];

  const exactMatch = voices.find((v) => v.lang.toLowerCase() === targetLower);
  if (exactMatch) {
    return { voice: exactMatch, matchedRequestedLanguage: true };
  }

  const prefixMatch = voices.find((v) =>
    v.lang.toLowerCase().startsWith(prefix),
  );
  if (prefixMatch) {
    return { voice: prefixMatch, matchedRequestedLanguage: true };
  }

  const fallback =
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    null;

  return {
    voice: fallback,
    matchedRequestedLanguage: prefix === 'en' && Boolean(fallback),
  };
}

export function speakVoice(
  text: string,
  options?: {
    rate?: number;
    lang?: VoiceLanguage;
    onStart?: () => void;
    onEnd?: () => void;
  },
): SpeakVoiceResult {
  const requestedLang = options?.lang ?? 'en-IN';

  if (!isSpeechSupported() || !text.trim()) {
    options?.onEnd?.();
    return {
      started: false,
      voiceMatched: false,
      resolvedLang: requestedLang,
    };
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  const { voice, matchedRequestedLanguage } =
    findVoiceForLanguage(requestedLang);

  if (voice) {
    utterance.voice = voice;
  }

  utterance.lang = voice?.lang || requestedLang;
  utterance.rate = options?.rate ?? 1;
  utterance.pitch = 1;

  activeUtterance = utterance;

  utterance.onstart = () => {
    if (activeUtterance === utterance) {
      options?.onStart?.();
    }
  };

  utterance.onend = () => {
    if (activeUtterance === utterance) {
      activeUtterance = null;
      options?.onEnd?.();
    }
  };

  utterance.onerror = () => {
    if (activeUtterance === utterance) {
      activeUtterance = null;
      options?.onEnd?.();
    }
  };

  window.speechSynthesis.speak(utterance);

  return {
    started: true,
    voiceMatched: matchedRequestedLanguage,
    resolvedLang: utterance.lang,
  };
}
