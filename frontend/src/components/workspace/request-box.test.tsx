import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RequestBox } from "@/components/workspace/request-box";
import type { VoiceInput, VoiceOutput } from "@/lib/voice/types";
import { ApiError } from "@/lib/fetcher";
import { CancelWaitingProvider } from "@/providers/cancel-waiting-provider";
import { VoiceProvider } from "@/providers/voice-provider";
import { controlService } from "@/services/control.service";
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

function renderBox(
  input: VoiceInput,
  output = silentOutput(),
  latestRunStatus: string | null = null
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CancelWaitingProvider>
        <VoiceProvider input={input} output={output}>
          <RequestBox
            sessionId="s1"
            latestRunStatus={latestRunStatus}
            onSent={vi.fn()}
          />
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

describe("RequestBox control mode", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings(true));
  });

  const controlMode = () =>
    userEvent.click(screen.getByRole("button", { name: "Control" }));

  it("sends the text as a command, then shows and speaks the reply", async () => {
    const send = vi.spyOn(controlService, "send").mockResolvedValue({
      intent: { kind: "query", channel: "temp" },
      reply: "temp is 31.5 °C.",
      executed: false,
    });
    const create = vi.spyOn(runsService, "createRun");
    const output = renderBox(new FakeVoiceInput());
    await waitFor(() => expect(settingsService.getSettings).toHaveBeenCalled());

    await controlMode();
    expect(screen.getByRole("button", { name: "Control" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await userEvent.type(textbox(), "what's the temperature?");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("temp is 31.5 °C.")).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith("what's the temperature?");
    expect(create).not.toHaveBeenCalled();
    expect(output.speak).toHaveBeenCalledWith("temp is 31.5 °C.");
    expect(textbox()).toHaveValue("");
  });

  it("works while a run is in progress and shows a refusal", async () => {
    vi.spyOn(controlService, "send").mockRejectedValue(
      new ApiError(409, "RUN_ACTIVE", "Another run is in progress.")
    );
    renderBox(new FakeVoiceInput(), silentOutput(), "coding");
    await controlMode();
    expect(screen.queryByText("A run is in progress.")).not.toBeInTheDocument();
    await userEvent.type(textbox(), "fan off for a minute");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Another run is in progress."
    );
    expect(textbox()).toHaveValue("fan off for a minute");
  });

  it("does not speak when spoken results are off", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue({
      ...settings(true),
      speak_results: false,
    });
    vi.spyOn(controlService, "send").mockResolvedValue({
      intent: { kind: "unknown" },
      reply: "I can read a value.",
      executed: false,
    });
    const output = renderBox(new FakeVoiceInput());
    await waitFor(() => expect(settingsService.getSettings).toHaveBeenCalled());
    await controlMode();
    await userEvent.type(textbox(), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("I can read a value.")).toBeInTheDocument();
    expect(output.speak).not.toHaveBeenCalled();
  });

  it("goes back to starting runs in Build mode", async () => {
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue({ id: "r1" } as Run);
    renderBox(new FakeVoiceInput());
    await controlMode();
    await userEvent.click(screen.getByRole("button", { name: "Build" }));
    await userEvent.type(textbox(), "blink the led");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({ request_text: "blink the led" })
      )
    );
  });
});
