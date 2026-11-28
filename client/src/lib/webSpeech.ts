// Browser-native Web Speech API wrapper for real-time, 100% free on-device speech-to-text.
// No cloud upload required, 0ms latency, zero API keys.

export function isWebSpeechSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition
  );
}

const LANG_MAP: Record<string, string> = {
  auto: "en-US",
  en: "en-US",
  hi: "hi-IN",
  ml: "ml-IN",
  ta: "ta-IN",
  kn: "kn-IN",
  es: "es-ES",
};

export interface WebSpeechCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (error: string) => void;
  onEnd: () => void;
}

export class WebSpeechRecognizer {
  private recognition: any = null;
  private isListening: boolean = false;
  private finalTranscript: string = "";
  private latestInterim: string = "";

  constructor() {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;
    }
  }

  public start(langHint: string = "auto", callbacks: WebSpeechCallbacks): boolean {
    if (!this.recognition) {
      callbacks.onError("Web Speech API is not supported in this browser.");
      return false;
    }

    try {
      this.recognition.abort();
    } catch {
      // ignore
    }

    this.finalTranscript = "";
    this.latestInterim = "";
    this.isListening = true;
    this.recognition.lang = LANG_MAP[langHint] || "en-US";

    this.recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const item = event.results[i];
        if (item.isFinal) {
          const piece = item[0].transcript.trim();
          if (piece) {
            this.finalTranscript += (this.finalTranscript ? " " : "") + piece;
          }
          callbacks.onFinal(this.finalTranscript);
        } else {
          interim += item[0].transcript;
        }
      }
      this.latestInterim = interim.trim();
      callbacks.onInterim(interim);
    };

    this.recognition.onerror = (event: any) => {
      if (event.error === "no-speech") {
        return; // normal pause
      }
      if (event.error === "aborted") {
        return;
      }
      callbacks.onError(event.error || "Speech recognition error");
    };

    this.recognition.onend = () => {
      this.isListening = false;
      callbacks.onEnd();
    };

    try {
      this.recognition.start();
      return true;
    } catch (err: any) {
      this.isListening = false;
      callbacks.onError(err.message || "Failed to start speech recognition.");
      return false;
    }
  }

  public stop(): string {
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
    }
    this.isListening = false;
    const combined = [this.finalTranscript, this.latestInterim].filter(Boolean).join(" ").trim();
    this.finalTranscript = "";
    this.latestInterim = "";
    return combined;
  }

  public abort(): void {
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
    }
    this.isListening = false;
    this.finalTranscript = "";
    this.latestInterim = "";
  }
}
