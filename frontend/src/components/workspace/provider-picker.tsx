"use client";

import * as React from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSettings, useUpdateSettings } from "@/hooks/queries/use-settings";
import { providerChoices, providerLabel, type Provider } from "@/lib/providers";
import type { SettingsUpdate } from "@/services/settings.service";

/** Picks the AI provider for the next runs. It edits the same global setting as the Settings page. */
export function ProviderPicker({ disabled }: { disabled: boolean }) {
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const id = React.useId();

  if (!settings) return null;

  const items = providerChoices(settings).map((p) => ({
    value: p,
    label: providerLabel(p),
  }));

  const pick = (next: Provider) => {
    if (next === settings.llm_provider) return;
    const body: SettingsUpdate = { llm_provider: next };
    // The provider cannot be its own fallback.
    if (next === settings.llm_fallback_provider)
      body.llm_fallback_provider = null;
    update.mutate(body);
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-muted-foreground text-sm">
          Provider
        </label>
        <Select
          items={items}
          value={settings.llm_provider}
          disabled={disabled || update.isPending}
          onValueChange={(value) => {
            if (value) pick(value as Provider);
          }}
        >
          <SelectTrigger id={id} size="sm" className="min-w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {update.error && (
        <p role="alert" className="text-destructive text-sm">
          {update.error.message}
        </p>
      )}
    </div>
  );
}
