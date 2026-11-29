import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSpeakResults } from "@/hooks/use-speak-results";
import type { VoiceOutput } from "@/lib/voice/types";
import { VoiceProvider } from "@/providers/voice-provider";
import { settingsService, type Settings } from "@/services/settings.service";
import type { ServerEvent } from "@/types/generated/events";

let handler: ((event: ServerEvent) => void) | null = null;
vi.mock("@/hooks/use-events", () => ({
  useEvents: (h: (event: ServerEvent) => void) => {
    handler = h;
  },
}));

const settings = (speak: boolean): Settings => ({
  auto_approve: false,
  available_providers: ["gemini"],
  device_mode: "virtual",
  llm_fallback_provider: null,
  llm_model: "gemini-test",
  llm_provider: "gemini",
  max_attempts: 5,
  speak_results: speak,
  voice_input_enabled: true,
});

const finished = (over: Partial<Record<string, unknown>> = {}) =>
  ({
    type: "run.finished",
    ts: "2026-01-01T00:00:00Z",
    run_id: "r1",
    session_id: "s1",
    status: "succeeded",
    version: { id: "v2", number: 2 },
    failure: null,
    tests_passed: 6,
    tests_total: 6,
    ...over,
  }) as unknown as ServerEvent;

function setup(output: VoiceOutput) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <VoiceProvider
        input={{ supported: false, start: vi.fn(), stop: vi.fn() }}
        output={output}
      >
        {children}
      </VoiceProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useSpeakResults("s1"), { wrapper });
}

const output = (supported = true): VoiceOutput => ({
  supported,
  speak: vi.fn(),
  cancel: vi.fn(),
});

describe("useSpeakResults", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    handler = null;
  });

  it("speaks the result of a run in this session", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(true));
    const out = output();
    setup(out);
    await waitFor(() => {
      handler!(finished());
      expect(out.speak).toHaveBeenCalledWith(
        "Done. All 6 tests passed. Version 2 is on your board."
      );
    });
  });

  it("ignores other sessions, other events and cancelled runs", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(true));
    const out = output();
    setup(out);
    // Speaking works once the settings are in; then the others must stay quiet.
    await waitFor(() => {
      handler!(finished());
      expect(out.speak).toHaveBeenCalled();
    });
    vi.mocked(out.speak).mockClear();

    handler!(finished({ session_id: "s2" }));
    handler!(finished({ status: "cancelled" }));
    handler!({ type: "run.status" } as unknown as ServerEvent);

    expect(out.speak).not.toHaveBeenCalled();
  });

  it("stays quiet when speaking results is turned off", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(false));
    const out = output();
    setup(out);
    await waitFor(() => expect(settingsService.getSettings).toHaveBeenCalled());
    await act(async () => {});

    handler!(finished());

    expect(out.speak).not.toHaveBeenCalled();
  });

  it("stays quiet without speech synthesis", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(true));
    const out = output(false);
    setup(out);
    await waitFor(() => expect(settingsService.getSettings).toHaveBeenCalled());
    await act(async () => {});

    handler!(finished());

    expect(out.speak).not.toHaveBeenCalled();
  });
});
