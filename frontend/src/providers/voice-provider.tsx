"use client";

import * as React from "react";

import { BrowserVoiceInput, BrowserVoiceOutput } from "@/lib/voice/browser";
import type { VoiceInput, VoiceOutput } from "@/lib/voice/types";

interface Voice {
  input: VoiceInput;
  output: VoiceOutput;
}

const VoiceContext = React.createContext<Voice | null>(null);

/** Supplies speech input and output; the browser's own by default. */
export function VoiceProvider({
  children,
  input,
  output,
}: {
  children: React.ReactNode;
  input?: VoiceInput;
  output?: VoiceOutput;
}) {
  const [voice] = React.useState<Voice>(() => ({
    input: input ?? new BrowserVoiceInput(),
    output: output ?? new BrowserVoiceOutput(),
  }));
  return (
    <VoiceContext.Provider value={voice}>{children}</VoiceContext.Provider>
  );
}

const noSubscription = () => () => {};

/** The voice input and output, and whether each works in this browser. Both read as
 * unsupported until the page runs in the browser, so the server render matches. */
export function useVoice(): Voice & {
  inputSupported: boolean;
  outputSupported: boolean;
} {
  const voice = React.useContext(VoiceContext);
  if (!voice) throw new Error("useVoice must be used inside VoiceProvider");
  const inputSupported = React.useSyncExternalStore(
    noSubscription,
    () => voice.input.supported,
    () => false
  );
  const outputSupported = React.useSyncExternalStore(
    noSubscription,
    () => voice.output.supported,
    () => false
  );
  return { ...voice, inputSupported, outputSupported };
}
