import type { SpokenLanguage } from '../types/ide';
import { SPOKEN_LANGUAGES } from '../data/languageTemplates';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;
}

let activeUtterance: SpeechSynthesisUtterance | null = null;
let lastTtsStartedAt = 0;
let ttsSafetyDurationMs = 0;
let lastTtsEndedAt = 0;

export function isTtsActive(): boolean {
  const now = Date.now();
  const synthSpeaking =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    window.speechSynthesis.speaking;

  if (synthSpeaking && now - lastTtsStartedAt < ttsSafetyDurationMs) {
    return true;
  }
  return lastTtsEndedAt > 0 && now - lastTtsEndedAt < 250;
}

export function speakText(text: string, enabled: boolean, rate = 1.0): void {
  if (!enabled || !text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const clampedRate = Math.min(Math.max(rate, 0.7), 1.6);
    utterance.rate = clampedRate;
    utterance.pitch = 1.0;
    utterance.lang = 'en-IN';
    activeUtterance = utterance;
    lastTtsStartedAt = Date.now();
    ttsSafetyDurationMs = Math.min(Math.max(Math.round((text.length * 70) / clampedRate), 1200), 6500);

    const markEnded = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      ttsSafetyDurationMs = 0;
      lastTtsEndedAt = Date.now();
    };

    utterance.onend = markEnded;
    utterance.onerror = markEnded;
    window.speechSynthesis.speak(utterance);
  } catch {
    activeUtterance = null;
    ttsSafetyDurationMs = 0;
  }
}

export function stopSpeaking(): void {
  activeUtterance = null;
  ttsSafetyDurationMs = 0;
  lastTtsEndedAt = 0;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export interface SpeechControllerCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence: number) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

export class VoiceRecognitionController {
  private recognition: SpeechRecognitionLike | null = null;
  private active = false;

  async start(
    spokenLanguage: SpokenLanguage,
    noiseSuppression: boolean,
    callbacks: SpeechControllerCallbacks,
  ): Promise<boolean> {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError(
        'Browser speech recognition is unavailable here. Use Demo Mode or the voice command input bar below.',
      );
      return false;
    }

    const selfEchoPhrases = [
      "i'm listening",
      'tell me what code you want to write',
      'your code has been added successfully',
      "i couldn't understand that completely",
      'could you repeat the instruction',
      'possible syntax error detected',
      'would you like me to fix it',
      'your program has executed successfully',
    ];

    const isLikelySelfEcho = (text: string): boolean => {
      if (!isTtsActive()) return false;
      const lower = text.toLowerCase();
      return selfEchoPhrases.some((p) => lower.includes(p));
    };
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const testStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            noiseSuppression,
            echoCancellation: true,
            autoGainControl: true,
          },
        });
        for (const track of testStream.getTracks()) {
          track.stop();
        }
      } catch {
        callbacks.onError(
          'Microphone permission was denied or unavailable. Switched to Demo Mode so you can test all voice commands.',
        );
        return false;
      }
    }

    const rec = new Ctor();
    rec.lang = SPOKEN_LANGUAGES[spokenLanguage].bcp47;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alt = result[0];
        if (!alt) continue;
        const text = alt.transcript.trim();
        if (!text || isLikelySelfEcho(text)) continue;

        if (result.isFinal) {
          const conf = typeof alt.confidence === 'number' && alt.confidence > 0 ? alt.confidence : 0.88;
          callbacks.onFinal(text, conf);
        } else {
          interim += (interim ? ' ' : '') + text;
        }
      }
      if (interim.trim()) {
        callbacks.onInterim(interim.trim());
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.stop();
        callbacks.onError('Microphone access was blocked by the browser. Please allow microphone permission.');
        return;
      }
      callbacks.onError(`Speech recognition error: ${event.error}`);
    };

    rec.onend = () => {
      if (this.active) {
        window.setTimeout(() => {
          if (!this.active || !this.recognition) return;
          try {
            rec.start();
          } catch {
            // Ignore InvalidStateError if already restarting
          }
        }, 150);
      } else {
        callbacks.onEnd();
      }
    };

    this.recognition = rec;
    this.active = true;
    try {
      rec.start();
      return true;
    } catch {
      this.stop();
      callbacks.onError('Could not start speech recognition.');
      return false;
    }
  }

  stop(): void {
    this.active = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
  }
}
