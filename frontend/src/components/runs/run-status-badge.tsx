import { Badge } from "@/components/ui/badge";
import { isTerminal, isWaiting, isWorking } from "@/lib/run-status";
import { statusTone, TONE_BADGE, TONE_DOT } from "@/lib/status-tone";
import { cn } from "@/lib/utils";

const LABELS: Record<string, string> = {
  pending: "Queued",
  understanding: "Understanding",
  generating_tests: "Writing tests",
  coding: "Coding",
  checking: "Checking",
  native_testing: "Testing",
  building: "Building",
  flashing: "Flashing",
  verifying: "Verifying",
  succeeded: "Succeeded",
  failed: "Failed",
  cancelled: "Cancelled",
};

function labelFor(status: string): string {
  if (isWaiting(status)) return "Needs you";
  if (isWorking(status) || isTerminal(status)) {
    return Object.hasOwn(LABELS, status) ? LABELS[status] : status;
  }
  return status;
}

export function RunStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const tone = statusTone(status);
  return (
    <Badge
      variant="outline"
      data-tone={tone}
      className={cn(
        "tabular-nums",
        TONE_BADGE[tone],
        tone === "live" && "motion-safe:animate-pulse",
        className
      )}
    >
      <span aria-hidden="true" className={cn(TONE_DOT[tone], "size-1.5")} />
      {labelFor(status)}
    </Badge>
  );
}
