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

export function speakVoice(
  text: string,
  options?: {
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
  },
): void {
  if (!isSpeechSupported() || !text.trim()) {
    options?.onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en'));

  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  utterance.lang = preferredVoice?.lang || 'en-US';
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
}
