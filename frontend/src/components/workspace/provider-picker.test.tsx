import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProviderPicker } from "@/components/workspace/provider-picker";
import { ApiError } from "@/lib/fetcher";
import { settingsService, type Settings } from "@/services/settings.service";

const settings: Settings = {
  auto_approve: false,
  available_providers: ["gemini", "ollama", "chat"],
  device_mode: "virtual",
  llm_fallback_provider: null,
  llm_model: "gemini-test",
  llm_provider: "gemini",
  max_attempts: 5,
  speak_results: false,
  voice_input_enabled: true,
};

const renderPicker = (disabled = false) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProviderPicker disabled={disabled} />
    </QueryClientProvider>
  );

describe("ProviderPicker", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(settingsService, "getSettings").mockResolvedValue(settings);
  });

  it("shows the current provider and offers the available ones", async () => {
    renderPicker();
    const trigger = await screen.findByRole("combobox", { name: "Provider" });
    expect(trigger).toHaveTextContent("gemini");
    await userEvent.click(trigger);
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "gemini",
      "ollama",
      "Chat app (MCP)",
    ]);
  });

  it("saves the picked provider as the global setting", async () => {
    const update = vi
      .spyOn(settingsService, "updateSettings")
      .mockResolvedValue({ ...settings, llm_provider: "chat" });
    renderPicker();
    await userEvent.click(
      await screen.findByRole("combobox", { name: "Provider" })
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Chat app (MCP)" })
    );
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ llm_provider: "chat" })
    );
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "Provider" })
      ).toHaveTextContent("Chat app (MCP)")
    );
  });

  it("clears the fallback when the picked provider is the fallback", async () => {
    vi.spyOn(settingsService, "getSettings").mockResolvedValue({
      ...settings,
      llm_fallback_provider: "ollama",
    });
    const update = vi
      .spyOn(settingsService, "updateSettings")
      .mockResolvedValue({
        ...settings,
        llm_provider: "ollama",
        llm_fallback_provider: null,
      });
    renderPicker();
    await userEvent.click(
      await screen.findByRole("combobox", { name: "Provider" })
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "ollama" })
    );
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        llm_provider: "ollama",
        llm_fallback_provider: null,
      })
    );
  });

  it("does not save when the current provider is picked again", async () => {
    const update = vi.spyOn(settingsService, "updateSettings");
    renderPicker();
    await userEvent.click(
      await screen.findByRole("combobox", { name: "Provider" })
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "gemini" })
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("shows the error when saving fails", async () => {
    vi.spyOn(settingsService, "updateSettings").mockRejectedValue(
      new ApiError(
        400,
        "PROVIDER_UNCONFIGURED",
        "The AI provider 'ollama' is not configured."
      )
    );
    renderPicker();
    await userEvent.click(
      await screen.findByRole("combobox", { name: "Provider" })
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "ollama" })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The AI provider 'ollama' is not configured."
    );
  });

  it("is disabled while a run is in progress", async () => {
    renderPicker(true);
    expect(
      await screen.findByRole("combobox", { name: "Provider" })
    ).toBeDisabled();
  });
});
