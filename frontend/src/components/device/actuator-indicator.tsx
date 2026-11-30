import { TONE_DOT } from "@/lib/status-tone";

export interface ActuatorIndicatorProps {
  id: string;
  on: boolean;
}

export function ActuatorIndicator({ id, on }: ActuatorIndicatorProps) {
  const state = on ? "on" : "off";
  return (
    <div
      role="group"
      aria-label={`${id} ${state}`}
      className="border-border bg-background/40 flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
    >
      <span className="truncate font-mono text-sm">{id}</span>
      <span className="flex items-center gap-2 text-sm">
        <span aria-hidden className={on ? TONE_DOT.ok : TONE_DOT.idle} />
        <span
          className={
            on ? "text-foreground font-medium" : "text-muted-foreground"
          }
        >
          {state}
        </span>
      </span>
    </div>
  );
}
