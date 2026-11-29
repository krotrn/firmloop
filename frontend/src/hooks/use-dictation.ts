"use client";

import * as React from "react";

import { useVoice } from "@/providers/voice-provider";

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed":
    "Microphone access is blocked. Allow it in the browser to speak a request.",
  "service-not-allowed":
    "Microphone access is blocked. Allow it in the browser to speak a request.",
  "no-speech": "No speech was heard. Try again.",
  "audio-capture": "No microphone was found.",
  network: "Speech recognition needs a network connection.",
};

export function dictationErrorMessage(error: string): string {
  return ERROR_MESSAGES[error] ?? `Voice input stopped (${error}).`;
}

/** Speech to text for one input. `onText` gets the live text, then the final text. */
export function useDictation(onText: (text: string, final: boolean) => void) {
  const { input, output, inputSupported } = useVoice();
  const [listening, setListening] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const onTextRef = React.useRef(onText);

  React.useEffect(() => {
    onTextRef.current = onText;
  });

  React.useEffect(() => () => input.stop(), [input]);

  const start = React.useCallback(() => {
    setError(null);
    // Do not let a spoken result talk over the user.
    output.cancel();
    setListening(true);
    input.start(
      (text) => onTextRef.current(text, false),
      (text) => {
        onTextRef.current(text, true);
        setListening(false);
      },
      (code) => {
        setError(code === "aborted" ? null : dictationErrorMessage(code));
        setListening(false);
      }
    );
  }, [input, output]);

  const stop = React.useCallback(() => input.stop(), [input]);

  return { supported: inputSupported, listening, error, start, stop };
}
