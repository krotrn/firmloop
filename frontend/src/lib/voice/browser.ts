import type {
  RecognitionCtor,
  RecognitionLike,
  SpeechHost,
  VoiceInput,
  VoiceOutput,
} from "@/lib/voice/types";

const LANG = "en-IN";

const browserHost = (): SpeechHost | null =>
  typeof window === "undefined" ? null : (window as unknown as SpeechHost);

/** The browser's speech recognizer (Chrome and Edge; needs a secure context such as localhost). */
export class BrowserVoiceInput implements VoiceInput {
  private readonly ctor: RecognitionCtor | undefined;
  private recognition: RecognitionLike | null = null;

  constructor(host: SpeechHost | null = browserHost()) {
    this.ctor = host?.SpeechRecognition ?? host?.webkitSpeechRecognition;
  }

  get supported(): boolean {
    return this.ctor !== undefined;
  }

  start(
    onPartial: (text: string) => void,
    onFinal: (text: string) => void,
    onError: (error: string) => void
  ): void {
    if (this.ctor === undefined) {
      onError("not-supported");
      return;
    }
    this.recognition?.stop();
    const rec = new this.ctor();
    rec.lang = LANG;
    rec.interimResults = true;
    rec.continuous = false;
    let latest = "";
    let done = false;
    rec.onresult = (event) => {
      let text = "";
      let final = true;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result === undefined) continue;
        text += result[0]?.transcript ?? "";
        if (!result.isFinal) final = false;
      }
      latest = text.trim();
      if (final) {
        done = true;
        onFinal(latest);
      } else {
        onPartial(latest);
      }
    };
    rec.onerror = (event) => {
      done = true;
      onError(event.error);
    };
    rec.onend = () => {
      if (this.recognition === rec) this.recognition = null;
      // A recognizer stopped early ends without a final result: keep what was heard, even
      // nothing, so the caller always learns that listening is over.
      if (!done) onFinal(latest);
      done = true;
    };
    this.recognition = rec;
    rec.start();
  }

  stop(): void {
    this.recognition?.stop();
  }
}

/** The browser's speech synthesis, with an Indian English voice when one is installed. */
export class BrowserVoiceOutput implements VoiceOutput {
  private readonly host: SpeechHost | null;

  constructor(host: SpeechHost | null = browserHost()) {
    this.host = host;
  }

  get supported(): boolean {
    return (
      this.host?.speechSynthesis !== undefined &&
      this.host.SpeechSynthesisUtterance !== undefined
    );
  }

  speak(text: string): void {
    const synth = this.host?.speechSynthesis;
    const Utterance = this.host?.SpeechSynthesisUtterance;
    if (synth === undefined || Utterance === undefined) return;
    synth.cancel();
    const utterance = new Utterance(text);
    const voice = synth
      .getVoices()
      .find((v) => v.lang.replace("_", "-") === LANG);
    if (voice !== undefined) {
      utterance.voice = voice;
      utterance.lang = LANG;
    }
    synth.speak(utterance);
  }

  cancel(): void {
    this.host?.speechSynthesis?.cancel();
  }
}
