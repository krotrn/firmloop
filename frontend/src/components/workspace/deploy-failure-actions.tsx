"use client";

import { Loader2Icon, RotateCcwIcon, WrenchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useRollback } from "@/hooks/queries/use-rollback";
import type { Run } from "@/services/runs.service";
import type { components } from "@/types/generated/api";

type VersionRef = components["schemas"]["VersionRef"];

/** A request to pre-fill: its text and the version the follow-up builds on. */
export interface FollowupDraft {
  text: string;
  baseVersion: VersionRef;
}

const versionLabel = (version: VersionRef): string =>
  version.number != null ? `v${version.number}` : "this version";

/** Ways out of a deploy whose on-board check failed: try again, or change the program. */
export function DeployFailureActions({
  run,
  sessionId,
  onFixWithFollowup,
}: {
  run: Run;
  sessionId: string;
  onFixWithFollowup: (draft: FollowupDraft) => void;
}) {
  const rollback = useRollback(sessionId);
  const target = run.target_version;
  if (
    run.kind !== "rollback" ||
    run.status !== "failed" ||
    run.failure?.code !== "VERIFY_FAILED" ||
    target === null
  ) {
    return null;
  }
  const label = versionLabel(target);
  const check = run.failure.message;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={rollback.isPending}
          onClick={() => rollback.mutate(target.id)}
        >
          {rollback.isPending ? (
            <Loader2Icon className="animate-spin" data-icon="inline-start" />
          ) : (
            <RotateCcwIcon data-icon="inline-start" />
          )}
          Retry deploy
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            onFixWithFollowup({
              text: `Deploying ${label} failed this check on the board: ${check}. Change the program so it passes.`,
              baseVersion: target,
            })
          }
        >
          <WrenchIcon data-icon="inline-start" />
          Fix with a follow-up
        </Button>
      </div>
      {rollback.isError && (
        <p role="alert" className="text-destructive text-sm">
          {rollback.error.message}
        </p>
      )}
    </div>
  );
}
