/** The parts of a `run.finished` event that are spoken. */
export interface FinishedRun {
  status: string;
  version?: { number?: number | null } | null;
  tests_passed?: number | null;
  tests_total?: number | null;
}

/** What to say when a run ends, or null to stay quiet (a cancel is the user's own action). */
export function spokenResult(run: FinishedRun): string | null {
  const total = run.tests_total ?? null;
  const passed = run.tests_passed ?? null;
  if (run.status === "succeeded") {
    const tests = total !== null ? ` All ${total} tests passed.` : "";
    const number = run.version?.number;
    const version =
      number != null
        ? ` Version ${number} is on your board.`
        : " The new version is on your board.";
    return `Done.${tests}${version}`;
  }
  if (run.status === "failed") {
    const tests =
      total !== null && passed !== null
        ? ` ${passed} of ${total} tests passed.`
        : "";
    return `The run failed.${tests} Your board is unchanged.`;
  }
  return null;
}
