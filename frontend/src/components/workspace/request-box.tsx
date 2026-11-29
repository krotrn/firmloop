"use client";

import {
  Loader2Icon,
  MicIcon,
  SendIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { FollowupDraft } from "@/components/workspace/deploy-failure-actions";
import { ProviderPicker } from "@/components/workspace/provider-picker";
import { useCreateRun } from "@/hooks/queries/use-runs";
import { useSettings } from "@/hooks/queries/use-settings";
import { useDictation } from "@/hooks/use-dictation";
import { isWorking } from "@/lib/run-status";
import { useCancelWaiting } from "@/providers/cancel-waiting-provider";

const MAX_LENGTH = 2000;
const COUNTER_FROM = 1800;

/** The request input. A `draft` pre-fills it and makes the run build on the draft's version;
 * remount (change the key) to apply a new draft. */
export function RequestBox({
  sessionId,
  latestRunStatus,
  onSent,
  draft = null,
}: {
  sessionId: string;
  latestRunStatus: string | null;
  onSent: () => void;
  draft?: FollowupDraft | null;
}) {
  const [text, setText] = React.useState(draft?.text ?? "");
  const [base, setBase] = React.useState(draft?.baseVersion ?? null);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // True while the text holds dictated words; clearing the box makes it typed text again.
  const [fromVoice, setFromVoice] = React.useState(false);
  const typedBeforeDictation = React.useRef("");
  const dictation = useDictation((spoken) => {
    const before = typedBeforeDictation.current;
    setText(before && spoken ? `${before} ${spoken}` : before || spoken);
    if (spoken) setFromVoice(true);
  });
  const { data: settings } = useSettings();
  const showMic = dictation.supported && settings?.voice_input_enabled === true;
  const createRun = useCreateRun(sessionId);
  const { runWithCancelWaiting } = useCancelWaiting();
  const inputId = React.useId();

  const trimmed = text.trim();
  const runInProgress = latestRunStatus !== null && isWorking(latestRunStatus);
  const canSend =
    trimmed.length > 0 &&
    trimmed.length <= MAX_LENGTH &&
    !sending &&
    !runInProgress &&
    !dictation.listening;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      const run = await runWithCancelWaiting((cancelWaiting) =>
        createRun.mutateAsync({
          requestText: trimmed,
          cancelWaiting,
          inputMode: fromVoice ? "voice" : "text",
          ...(base ? { baseVersionId: base.id } : {}),
        })
      );
      // No run means the user chose to keep the waiting run: nothing was sent.
      if (run === undefined) return;
      setText("");
      setBase(null);
      setFromVoice(false);
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the request");
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        Request
      </label>
      <Textarea
        id={inputId}
        value={text}
        placeholder="What should the board do?"
        rows={3}
        autoFocus={draft !== null}
        readOnly={dictation.listening}
        onChange={(event) => {
          setText(event.target.value);
          if (event.target.value.trim() === "") setFromVoice(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="text-muted-foreground flex items-center gap-3 text-sm">
          {base && (
            <span className="flex items-center gap-1">
              Builds on{" "}
              {base.number != null ? `v${base.number}` : "an older version"}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Build on the current version instead"
                onClick={() => setBase(null)}
              >
                <XIcon />
              </Button>
            </span>
          )}
          {dictation.listening && <span>Listening…</span>}
          {runInProgress && <span>A run is in progress.</span>}
          {text.length > COUNTER_FROM && (
            <span
              className={
                trimmed.length > MAX_LENGTH
                  ? "text-destructive tabular-nums"
                  : "tabular-nums"
              }
            >
              {text.length}/{MAX_LENGTH}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <ProviderPicker disabled={runInProgress || sending} />
          {showMic && (
            <Button
              type="button"
              variant={dictation.listening ? "destructive" : "outline"}
              size="icon"
              aria-label={
                dictation.listening ? "Stop listening" : "Speak a request"
              }
              aria-pressed={dictation.listening}
              disabled={sending}
              onClick={() => {
                if (dictation.listening) {
                  dictation.stop();
                  return;
                }
                typedBeforeDictation.current = text.trim();
                dictation.start();
              }}
            >
              {dictation.listening ? <SquareIcon /> : <MicIcon />}
            </Button>
          )}
          <Button type="submit" disabled={!canSend}>
            {sending ? (
              <Loader2Icon className="animate-spin" data-icon="inline-start" />
            ) : (
              <SendIcon data-icon="inline-start" />
            )}
            Send
          </Button>
        </div>
      </div>
      {dictation.error && (
        <p role="status" className="text-destructive text-sm">
          {dictation.error}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </form>
  );
}
