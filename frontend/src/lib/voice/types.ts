/** Speech to text. `start` reports partial text while the user speaks, then the final text
 * once (empty when nothing was heard), or an error. Either way listening is over. */
export interface VoiceInput {
  readonly supported: boolean;
  start(
    onPartial: (text: string) => void,
    onFinal: (text: string) => void,
    onError: (error: string) => void
  ): void;
  stop(): void;
}

/** Text to speech. Speaking again cuts off what is still being said. */
export interface VoiceOutput {
  readonly supported: boolean;
  speak(text: string): void;
  cancel(): void;
}

// The parts of the browser speech APIs the implementations use. Browsers ship the recognizer
// under different names and the DOM typings do not cover it, so these describe it by shape.

export interface RecognitionAlternativeLike {
  readonly transcript: string;
}

export interface RecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternativeLike | undefined;
}

export interface RecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResultLike>;
}

export interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type RecognitionCtor = new () => RecognitionLike;

export interface VoiceLike {
  readonly lang: string;
  readonly name: string;
}

export interface UtteranceLike {
  text: string;
  lang: string;
  voice: VoiceLike | null;
}

export type UtteranceCtor = new (text: string) => UtteranceLike;

export interface SynthesisLike {
  getVoices(): VoiceLike[];
  speak(utterance: UtteranceLike): void;
  cancel(): void;
}

/** Where the speech APIs live: `window` in the browser, a fake in tests. */
export interface SpeechHost {
  SpeechRecognition?: RecognitionCtor | undefined;
  webkitSpeechRecognition?: RecognitionCtor | undefined;
  speechSynthesis?: SynthesisLike | undefined;
  SpeechSynthesisUtterance?: UtteranceCtor | undefined;
}
