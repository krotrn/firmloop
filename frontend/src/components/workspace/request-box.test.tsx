import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RequestBox } from "@/components/workspace/request-box";
import type { VoiceInput, VoiceOutput } from "@/lib/voice/types";
import { CancelWaitingProvider } from "@/providers/cancel-waiting-provider";
import { VoiceProvider } from "@/providers/voice-provider";
import { runsService, type Run } from "@/services/runs.service";
import { settingsService, type Settings } from "@/services/settings.service";

/** A recognizer the test drives by hand. */
class FakeVoiceInput implements VoiceInput {
  supported = true;
  onPartial: (text: string) => void = () => {};
  onFinal: (text: string) => void = () => {};
  onError: (error: string) => void = () => {};
  start = vi.fn(
    (
      onPartial: (text: string) => void,
      onFinal: (text: string) => void,
      onError: (error: string) => void
    ) => {
      this.onPartial = onPartial;
      this.onFinal = onFinal;
      this.onError = onError;
    }
  );
  stop = vi.fn(() => this.onFinal(""));
}

const silentOutput = (): VoiceOutput => ({
  supported: true,
  speak: vi.fn(),
  cancel: vi.fn(),
});

const settings = (voice: boolean): Settings => ({
  auto_approve: false,
  available_providers: ["gemini"],
  device_mode: "virtual",
  llm_fallback_provider: null,
  llm_model: "gemini-test",
  llm_provider: "gemini",
  max_attempts: 5,
  speak_results: true,
  voice_input_enabled: voice,
});

function renderBox(input: VoiceInput, output = silentOutput()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CancelWaitingProvider>
        <VoiceProvider input={input} output={output}>
          <RequestBox sessionId="s1" latestRunStatus={null} onSent={vi.fn()} />
        </VoiceProvider>
      </CancelWaitingProvider>
    </QueryClientProvider>
  );
  return output;
}

const textbox = () => screen.getByRole("textbox", { name: "Request" });
const mic = () => screen.findByRole("button", { name: "Speak a request" });

describe("RequestBox voice input", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(true));
  });

  it("hides the mic when the browser has no speech recognition", async () => {
    const input = new FakeVoiceInput();
    input.supported = false;
    renderBox(input);
    await screen.findByRole("button", { name: "Send" });
    await waitFor(() => expect(settingsService.getSettings).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: "Speak a request" })
    ).not.toBeInTheDocument();
  });

  it("hides the mic when voice input is turned off in settings", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(false));
    renderBox(new FakeVoiceInput());
    await waitFor(() => expect(settingsService.getSettings).toHaveBeenCalled());
    await act(async () => {});
    expect(
      screen.queryByRole("button", { name: "Speak a request" })
    ).not.toBeInTheDocument();
  });

  it("shows the live transcript, never sends by itself, and sends as voice", async () => {
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue({ id: "r1" } as Run);
    const input = new FakeVoiceInput();
    const output = renderBox(input);

    await userEvent.click(await mic());
    expect(output.cancel).toHaveBeenCalled();
    expect(screen.getByText("Listening…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    act(() => input.onPartial("turn the fan"));
    expect(textbox()).toHaveValue("turn the fan");
    act(() => input.onFinal("turn the fan on above 30"));

    expect(textbox()).toHaveValue("turn the fan on above 30");
    expect(screen.queryByText("Listening…")).not.toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await userEvent.type(textbox(), " degrees");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith("s1", {
        request_text: "turn the fan on above 30 degrees",
        input_mode: "voice",
        cancel_waiting: false,
      })
    );
  });

  it("adds dictated words after text that was already typed", async () => {
    const input = new FakeVoiceInput();
    renderBox(input);
    await userEvent.type(textbox(), "Blink the LED");

    await userEvent.click(await mic());
    act(() => input.onFinal("every second"));

    expect(textbox()).toHaveValue("Blink the LED every second");
  });

  it("sends as text when the dictated words were fully retyped", async () => {
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue({ id: "r1" } as Run);
    const input = new FakeVoiceInput();
    renderBox(input);

    await userEvent.click(await mic());
    act(() => input.onFinal("turn the fan on"));
    await userEvent.clear(textbox());
    await userEvent.type(textbox(), "blink the led");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({ input_mode: "text" })
      )
    );
  });

  it("stops listening when the mic is pressed again", async () => {
    const input = new FakeVoiceInput();
    renderBox(input);

    await userEvent.click(await mic());
    await userEvent.click(
      screen.getByRole("button", { name: "Stop listening" })
    );

    expect(input.stop).toHaveBeenCalled();
    expect(await mic()).toBeInTheDocument();
  });

  it("explains a blocked microphone", async () => {
    const input = new FakeVoiceInput();
    renderBox(input);

    await userEvent.click(await mic());
    act(() => input.onError("not-allowed"));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Microphone access is blocked"
    );
  });
});
