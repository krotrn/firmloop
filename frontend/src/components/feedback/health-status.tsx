"use client";

import { cn } from "@/lib/utils";
import { useHealthQuery } from "@/hooks/queries/use-health";

export function HealthStatus() {
  const { data, isPending, isError } = useHealthQuery();

  let label: string;
  let tone: "ok" | "bad" | "pending";
  if (isPending) {
    label = "checking…";
    tone = "pending";
  } else if (isError) {
    label = "backend down";
    tone = "bad";
  } else if (!data.ok) {
    // The backend answered, so name what is down instead of blaming the backend itself.
    const down = Object.entries(data.services ?? {})
      .filter(([, state]) => state === "down")
      .map(([name]) => name);
    label = down.length > 0 ? `${down.join(", ")} down` : "backend degraded";
    tone = "bad";
  } else {
    label = "backend ok";
    tone = "ok";
  }

  const badge = (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
        tone === "ok" && "border-status-ok/35 bg-status-ok/10 text-status-ok",
        tone === "bad" &&
          "border-status-fail/40 bg-status-fail/10 text-rose-400",
        tone === "pending" &&
          "border-status-idle/60 text-muted-foreground bg-transparent"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          tone === "ok" && "bg-status-ok ring-status-ok/25 ring-2",
          tone === "bad" && "bg-status-fail ring-status-fail/25 ring-2",
          tone === "pending" && "bg-status-idle"
        )}
      />
      {label}
    </span>
  );

  return (
    <div role="status" aria-live="polite">
      {badge}
    </div>
  );
}
