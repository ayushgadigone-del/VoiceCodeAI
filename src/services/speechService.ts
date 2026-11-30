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

export function speakText(text: string, enabled: boolean, rate = 1.0): void {
  if (!enabled || !text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = Math.min(Math.max(rate, 0.7), 1.6);
    utterance.pitch = 1.0;
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors in restricted environments
  }
}

export function stopSpeaking(): void {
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
  private micStream: MediaStream | null = null;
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

    // Request microphone with noise suppression & echo cancellation
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            noiseSuppression,
            echoCancellation: true,
            autoGainControl: true,
          },
        });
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
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alt = result[0];
        if (!alt) continue;
        if (result.isFinal) {
          const conf = typeof alt.confidence === 'number' && alt.confidence > 0 ? alt.confidence : 0.88;
          callbacks.onFinal(alt.transcript.trim(), conf);
        } else {
          interim += alt.transcript;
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
      callbacks.onError(`Speech recognition error: ${event.error}`);
    };

    rec.onend = () => {
      if (this.active) {
        try {
          rec.start();
        } catch {
          this.stop();
          callbacks.onEnd();
        }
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
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
  }
}
