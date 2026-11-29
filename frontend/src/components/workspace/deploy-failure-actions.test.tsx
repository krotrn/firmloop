import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DeployFailureActions } from "@/components/workspace/deploy-failure-actions";
import { ApiError } from "@/lib/fetcher";
import type { Run } from "@/services/runs.service";
import * as versions from "@/services/session-versions.service";

const runWithCancelWaiting = vi.fn();
vi.mock("@/providers/cancel-waiting-provider", () => ({
  useCancelWaiting: () => ({ runWithCancelWaiting }),
}));

const failedDeploy = (overrides: Partial<Run> = {}): Run =>
  ({
    id: "r9",
    session_id: "s1",
    kind: "rollback",
    status: "failed",
    target_version: { id: "v1", number: 1 },
    failure: {
      code: "VERIFY_FAILED",
      message: "b:r1:hi: expected fan == true within 200 ms after 1000 ms",
      details: {},
    },
    ...overrides,
  }) as unknown as Run;

const renderActions = (run: Run, onFix = vi.fn()) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <DeployFailureActions
        run={run}
        sessionId="s1"
        onFixWithFollowup={onFix}
      />
    </QueryClientProvider>
  );
  return onFix;
};

describe("DeployFailureActions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    runWithCancelWaiting.mockReset();
    runWithCancelWaiting.mockImplementation(
      (send: (cancelWaiting: boolean) => Promise<unknown>) => send(false)
    );
  });

  it("retries the deploy of the same version", async () => {
    const rollback = vi
      .spyOn(versions, "rollbackVersion")
      .mockResolvedValue({ id: "r10" } as Run);
    renderActions(failedDeploy());

    await userEvent.click(screen.getByRole("button", { name: "Retry deploy" }));

    await waitFor(() => expect(rollback).toHaveBeenCalledWith("v1", false));
  });

  it("shows why a retry was refused", async () => {
    vi.spyOn(versions, "rollbackVersion").mockRejectedValue(
      new ApiError(409, "RUN_ACTIVE", "A run is already working.")
    );
    renderActions(failedDeploy());

    await userEvent.click(screen.getByRole("button", { name: "Retry deploy" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A run is already working."
    );
  });

  it("hands a follow-up draft that names the failing check and builds on the version", async () => {
    const onFix = renderActions(failedDeploy());

    await userEvent.click(
      screen.getByRole("button", { name: "Fix with a follow-up" })
    );

    expect(onFix).toHaveBeenCalledTimes(1);
    const draft = onFix.mock.calls[0]![0];
    expect(draft.baseVersion).toEqual({ id: "v1", number: 1 });
    expect(draft.text).toContain("v1");
    expect(draft.text).toContain(
      "b:r1:hi: expected fan == true within 200 ms after 1000 ms"
    );
  });

  it.each([
    ["a request run", { kind: "request" }],
    ["a deploy that succeeded", { status: "succeeded", failure: null }],
    [
      "a deploy that failed to flash",
      {
        failure: { code: "FLASH_FAILED", message: "no board", details: {} },
      },
    ],
    ["a deploy without a target", { target_version: null }],
  ] as const)("shows nothing for %s", (_name, overrides) => {
    renderActions(failedDeploy(overrides as Partial<Run>));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
