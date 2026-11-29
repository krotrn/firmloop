import type { Settings } from "@/services/settings.service";

export type Provider = Settings["llm_provider"];

const PROVIDER_LABELS: Partial<Record<Provider, string>> = {
  chat: "Chat app (MCP)",
};

export const providerLabel = (p: Provider): string => PROVIDER_LABELS[p] ?? p;

/** The providers a user may pick: the configured ones, plus the current one if it is not. */
export const providerChoices = (settings: Settings): Provider[] =>
  Array.from(
    new Set<Provider>([...settings.available_providers, settings.llm_provider])
  );
