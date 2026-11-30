export interface OledDisplayProps {
  rows: number;
  cols: number;
  lines: readonly string[];
}

/** A dark monospace box of `rows` lines, each padded or clipped to `cols` characters. */
export function OledDisplay({ rows, cols, lines }: OledDisplayProps) {
  const shown = Array.from({ length: rows }, (_, index) =>
    (lines[index] ?? "").slice(0, cols).padEnd(cols, " ")
  );
  return (
    <div
      role="group"
      aria-label="Display"
      className="w-fit max-w-full overflow-x-auto rounded-lg border border-white/10 bg-black p-3 font-mono text-[13px] leading-5 text-emerald-300 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.03),inset_0_0_24px_rgb(16_185_129/0.06)]"
    >
      {shown.map((line, index) => (
        <div key={index} className="whitespace-pre" data-testid="oled-line">
          {line}
        </div>
      ))}
    </div>
  );
}
