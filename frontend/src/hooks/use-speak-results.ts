"use client";

import { useSettings } from "@/hooks/queries/use-settings";
import { useEvents } from "@/hooks/use-events";
import { spokenResult } from "@/lib/voice/messages";
import { useVoice } from "@/providers/voice-provider";

/** Reads out how each run of `sessionId` ended, when the `speak_results` setting is on. */
export function useSpeakResults(sessionId: string) {
  const { output, outputSupported } = useVoice();
  const { data: settings } = useSettings();
  const enabled = outputSupported && settings?.speak_results === true;

  useEvents((event) => {
    if (!enabled) return;
    if (event.type !== "run.finished" || event.session_id !== sessionId) return;
    const text = spokenResult(event);
    if (text !== null) output.speak(text);
  });
}
