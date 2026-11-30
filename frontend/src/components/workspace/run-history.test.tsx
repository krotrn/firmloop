import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RunHistory } from "@/components/workspace/run-history";
import type { Run, RunList } from "@/services/runs.service";

const run = (id: string, text: string): Run =>
  ({
    id,
    kind: "request",
    status: "succeeded",
    request_text: text,
    started_at: "2026-01-01T00:00:00Z",
    result_version: null,
  }) as unknown as Run;

function runsOf(items: Run[]) {
  return {
    isPending: false,
    isError: false,
    data: { pages: [{ items }], pageParams: [] },
    hasNextPage: false,
  } as unknown as UseInfiniteQueryResult<InfiniteData<RunList>, Error>;
}

describe("RunHistory", () => {
  it("marks only the selected row as current", () => {
    render(
      <RunHistory
        runs={runsOf([run("a", "Blink"), run("b", "Fan")])}
        selectedId="b"
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: /Fan/ })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(screen.getByRole("button", { name: /Blink/ })).not.toHaveAttribute(
      "aria-current"
    );
  });
});
