import { isWaiting, isWorking } from "@/lib/run-status";

export type StatusTone =
  "ok" | "live" | "waiting" | "failed" | "cancelled" | "idle";

export function statusTone(status: string | null | undefined): StatusTone {
  if (!status) return "idle";
  if (isWorking(status)) return "live";
  if (isWaiting(status)) return "waiting";
  if (status === "succeeded") return "ok";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "cancelled";
  return "idle";
}

export const TONE_DOT: Record<StatusTone, string> = {
  ok: "size-2 shrink-0 rounded-full bg-status-ok",
  live: "size-2 shrink-0 rounded-full bg-status-live shadow-[0_0_0_3px_rgb(96_165_250/0.2),0_0_10px_rgb(96_165_250/0.6)] motion-safe:animate-pulse",
  waiting: "size-2 shrink-0 rounded-full bg-status-wait",
  failed: "size-2 shrink-0 rounded-full bg-status-fail",
  cancelled: "size-2 shrink-0 rounded-full bg-status-cancelled",
  idle: "size-2 shrink-0 rounded-full border border-muted-foreground/70 bg-transparent",
};

export const TONE_BADGE: Record<StatusTone, string> = {
  ok: "border-status-ok/35 bg-status-ok/15 text-status-ok",
  live: "border-status-live/40 bg-status-live/15 text-status-live",
  waiting: "border-status-wait/35 bg-status-wait/15 text-status-wait",
  failed: "border-status-fail/40 bg-status-fail/15 text-rose-400",
  cancelled:
    "border-status-cancelled/40 bg-status-cancelled/15 text-muted-foreground",
  idle: "border-status-idle/60 bg-transparent text-muted-foreground",
};

export const TONE_TEXT: Record<StatusTone, string> = {
  ok: "text-status-ok",
  live: "text-status-live",
  waiting: "text-status-wait",
  failed: "text-rose-400",
  cancelled: "text-muted-foreground",
  idle: "text-muted-foreground",
};
