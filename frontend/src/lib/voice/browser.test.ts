import { describe, expect, it, vi } from "vitest";

import { BrowserVoiceInput, BrowserVoiceOutput } from "@/lib/voice/browser";
import type {
  RecognitionLike,
  SpeechHost,
  SynthesisLike,
  UtteranceLike,
  VoiceLike,
} from "@/lib/voice/types";

/** A fake recognizer that records its settings and lets the test fire events. */
class FakeRecognition implements RecognitionLike {
  static last: FakeRecognition | null = null;
  lang = "";
  interimResults = false;
  continuous = true;
  onresult: RecognitionLike["onresult"] = null;
  onerror: RecognitionLike["onerror"] = null;
  onend: RecognitionLike["onend"] = null;
  started = false;
  stopped = false;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
  /** Fire a result event with `parts` as [transcript, isFinal] pairs. */
  emit(parts: [string, boolean][]) {
    const results = parts.map(([transcript, isFinal]) =>
      Object.assign([{ transcript }], { isFinal })
    );
    this.onresult?.({ resultIndex: 0, results });
  }
}

const host = (overrides: Partial<SpeechHost> = {}): SpeechHost => ({
  SpeechRecognition: undefined,
  webkitSpeechRecognition: undefined,
  speechSynthesis: undefined,
  SpeechSynthesisUtterance: undefined,
  ...overrides,
});

describe("BrowserVoiceInput", () => {
  it("is unsupported without a speech recognizer", () => {
    expect(new BrowserVoiceInput(host()).supported).toBe(false);
    expect(new BrowserVoiceInput(null).supported).toBe(false);
  });

  it("uses the webkit-prefixed recognizer with Indian English, interim results, single shot", () => {
    const input = new BrowserVoiceInput(
      host({ webkitSpeechRecognition: FakeRecognition })
    );
    expect(input.supported).toBe(true);

    input.start(vi.fn(), vi.fn(), vi.fn());

    const rec = FakeRecognition.last!;
    expect(rec.started).toBe(true);
    expect([rec.lang, rec.interimResults, rec.continuous]).toEqual([
      "en-IN",
      true,
      false,
    ]);
  });

  it("reports partial text, then the final text", () => {
    const onPartial = vi.fn();
    const onFinal = vi.fn();
    const input = new BrowserVoiceInput(
      host({ SpeechRecognition: FakeRecognition })
    );
    input.start(onPartial, onFinal, vi.fn());
    const rec = FakeRecognition.last!;

    rec.emit([["turn the fan", false]]);
    rec.emit([
      ["turn the fan on", true],
      [" above 30", false],
    ]);
    rec.emit([
      ["turn the fan on", true],
      [" above 30 degrees", true],
    ]);

    expect(onPartial.mock.calls).toEqual([
      ["turn the fan"],
      ["turn the fan on above 30"],
    ]);
    expect(onFinal).toHaveBeenCalledWith("turn the fan on above 30 degrees");
  });

  it("passes recognizer errors on and stops", () => {
    const onError = vi.fn();
    const input = new BrowserVoiceInput(
      host({ SpeechRecognition: FakeRecognition })
    );
    input.start(vi.fn(), vi.fn(), onError);
    const rec = FakeRecognition.last!;

    rec.onerror?.({ error: "not-allowed" });
    input.stop();

    expect(onError).toHaveBeenCalledWith("not-allowed");
    expect(rec.stopped).toBe(true);
  });

  it("reports the last partial text as final when the recognizer ends without one", () => {
    const onFinal = vi.fn();
    const input = new BrowserVoiceInput(
      host({ SpeechRecognition: FakeRecognition })
    );
    input.start(vi.fn(), onFinal, vi.fn());
    const rec = FakeRecognition.last!;

    rec.emit([["blink the led", false]]);
    rec.onend?.();

    expect(onFinal).toHaveBeenCalledWith("blink the led");
  });

  it("reports an empty final text when the recognizer ends having heard nothing", () => {
    const onFinal = vi.fn();
    const input = new BrowserVoiceInput(
      host({ SpeechRecognition: FakeRecognition })
    );
    input.start(vi.fn(), onFinal, vi.fn());

    FakeRecognition.last!.onend?.();

    expect(onFinal).toHaveBeenCalledWith("");
  });

  it("reports the final text only once", () => {
    const onFinal = vi.fn();
    const input = new BrowserVoiceInput(
      host({ SpeechRecognition: FakeRecognition })
    );
    input.start(vi.fn(), onFinal, vi.fn());
    const rec = FakeRecognition.last!;

    rec.emit([["fan on", true]]);
    rec.onend?.();

    expect(onFinal).toHaveBeenCalledTimes(1);
  });
});

class FakeUtterance implements UtteranceLike {
  lang = "";
  voice: VoiceLike | null = null;
  constructor(public text: string) {}
}

const synth = (
  voices: VoiceLike[]
): SynthesisLike & { spoken: FakeUtterance[] } => {
  const spoken: FakeUtterance[] = [];
  return {
    spoken,
    getVoices: () => voices,
    speak: vi.fn((u: UtteranceLike) => {
      spoken.push(u as FakeUtterance);
    }),
    cancel: vi.fn(),
  };
};

describe("BrowserVoiceOutput", () => {
  it("prefers an Indian English voice", () => {
    const s = synth([
      { lang: "en-US", name: "US" },
      { lang: "en-IN", name: "India" },
    ]);
    const output = new BrowserVoiceOutput(
      host({ speechSynthesis: s, SpeechSynthesisUtterance: FakeUtterance })
    );

    output.speak("Done.");

    expect(s.cancel).toHaveBeenCalled();
    expect(s.spoken).toHaveLength(1);
    expect(s.spoken[0]!.text).toBe("Done.");
    expect(s.spoken[0]!.voice?.name).toBe("India");
    expect(s.spoken[0]!.lang).toBe("en-IN");
  });

  it("falls back to the default voice", () => {
    const s = synth([{ lang: "en-US", name: "US" }]);
    const output = new BrowserVoiceOutput(
      host({ speechSynthesis: s, SpeechSynthesisUtterance: FakeUtterance })
    );

    output.speak("Done.");

    expect(s.spoken[0]!.voice).toBeNull();
  });

  it("does nothing without speech synthesis", () => {
    const output = new BrowserVoiceOutput(host());
    expect(output.supported).toBe(false);
    expect(() => {
      output.speak("Done.");
      output.cancel();
    }).not.toThrow();
  });
});
