"use client";

import Link from "next/link";
import * as React from "react";

import { DevicePanel } from "@/components/device/device-panel";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VersionsList } from "@/components/versions/versions-list";
import type { FollowupDraft } from "@/components/workspace/deploy-failure-actions";
import { RequestBox } from "@/components/workspace/request-box";
import { RunHistory } from "@/components/workspace/run-history";
import { RunPanel } from "@/components/workspace/run-panel";
import { SessionHeader } from "@/components/workspace/session-header";
import { SpecCard } from "@/components/spec/spec-card";
import { useDevice } from "@/hooks/queries/use-device";
import { useSessionRuns } from "@/hooks/queries/use-runs";
import { useSession } from "@/hooks/queries/use-sessions";
import { useSessionLive } from "@/hooks/use-session-live";
import { useSpeakResults } from "@/hooks/use-speak-results";
import { isApiError } from "@/lib/fetcher";
import { cn } from "@/lib/utils";

const WORKSPACE = "mx-auto w-full max-w-screen-2xl px-4 py-8 sm:px-6 lg:px-8";

const GRID =
  "grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] xl:grid-cols-[240px_minmax(0,1fr)_340px] xl:grid-rows-[auto_1fr]";

const SIDE_PANE =
  "min-w-0 lg:self-start xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto";

// Mobile order is compose, board, run tabs, side pane. From lg the side pane takes the
// first column and the board sits at the top of the centre; from xl it moves to its own rail.
const AREA = {
  compose:
    "flex min-w-0 flex-col gap-6 lg:col-start-2 lg:row-start-2 xl:row-start-1",
  board: cn(
    SIDE_PANE,
    "@container lg:col-start-2 lg:row-start-1 xl:col-start-3 xl:row-span-2"
  ),
  run: "min-w-0 lg:col-start-2 lg:row-start-3 xl:row-start-2",
  side: cn(
    SIDE_PANE,
    "flex flex-col gap-6 lg:col-start-1 lg:row-span-3 lg:row-start-1 xl:row-span-2"
  ),
};

function WorkspaceSkeleton() {
  return (
    <div role="status" aria-label="Loading session" className={WORKSPACE}>
      <div className="mb-6 space-y-3">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-48" />
      </div>
      <div className={GRID}>
        <div className={AREA.compose}>
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
        <Skeleton className={cn(AREA.board, "h-64 rounded-xl")} />
        <div className={cn(AREA.run, "space-y-4")}>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
        <div className={AREA.side}>
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function SessionWorkspace({ id }: { id: string }) {
  const session = useSession(id);
  const runs = useSessionRuns(id);
  const device = useDevice();
  useSessionLive(id);
  useSpeakResults(id);
  // null follows the newest run; an id pins that run.
  const [pinnedRunId, setPinnedRunId] = React.useState<string | null>(null);
  // A pre-filled follow-up; the counter remounts the request box for each new draft.
  const [draft, setDraft] = React.useState<{
    key: number;
    value: FollowupDraft;
  } | null>(null);

  if (session.isPending) return <WorkspaceSkeleton />;

  if (session.isError) {
    const notFound = isApiError(session.error) && session.error.status === 404;
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 px-4 py-20 text-center">
        {notFound ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">
              Session not found
            </h1>
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              Back to sessions
            </Link>
          </>
        ) : (
          <>
            <p role="alert" className="text-muted-foreground text-sm">
              {session.error.message}
            </p>
            <Button variant="outline" onClick={() => void session.refetch()}>
              Retry
            </Button>
          </>
        )}
      </div>
    );
  }

  const items = runs.data?.pages.flatMap((page) => page.items) ?? [];
  const newest = items[0] ?? null;
  const pinned = pinnedRunId
    ? (items.find((run) => run.id === pinnedRunId) ?? null)
    : null;
  if (pinnedRunId && !pinned && runs.data) {
    // The pinned run is gone from the list: follow the newest again.
    setPinnedRunId(null);
  }
  const selected = pinned ?? newest;
  const latestStatus = newest?.status ?? session.data.last_run?.status ?? null;

  const deviceMode = device.data?.mode ?? null;

  return (
    <div className={WORKSPACE}>
      <SessionHeader
        session={session.data}
        device={device.data}
        deviceIsPending={device.isPending}
        deviceIsError={device.isError}
      />
      <div className={GRID}>
        <div className={AREA.compose}>
          <RequestBox
            key={draft?.key ?? 0}
            sessionId={id}
            latestRunStatus={latestStatus}
            draft={draft?.value ?? null}
            onSent={() => {
              setPinnedRunId(null);
              setDraft(null);
            }}
          />
          {selected ? <SpecCard key={selected.id} run={selected} /> : null}
        </div>
        <aside aria-label="Board" className={AREA.board}>
          <div className="border-border bg-card rounded-xl border p-4 shadow-sm shadow-black/20">
            <h2 className="text-muted-foreground mb-4 text-xs font-semibold tracking-wider uppercase">
              Board
            </h2>
            {deviceMode ? (
              <DevicePanel mode={deviceMode} />
            ) : (
              <EmptyState
                title="No device details"
                description="Board details appear here once they are available."
                className="p-6"
              />
            )}
          </div>
        </aside>
        <section aria-labelledby="run-heading" className={AREA.run}>
          <h2 id="run-heading" className="sr-only">
            Run
          </h2>
          <RunPanel
            run={selected}
            sessionId={id}
            deviceMode={deviceMode}
            onFixWithFollowup={(value) =>
              setDraft((prev) => ({ key: (prev?.key ?? 0) + 1, value }))
            }
          />
        </section>
        <aside aria-label="Runs and versions" className={AREA.side}>
          <RunHistory
            runs={runs}
            selectedId={selected?.id ?? null}
            onSelect={(runId) =>
              setPinnedRunId(runId === newest?.id ? null : runId)
            }
          />
          <VersionsList sessionId={id} />
        </aside>
      </div>
    </div>
  );
}
