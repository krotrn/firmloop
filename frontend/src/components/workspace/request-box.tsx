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
import { useControl } from "@/hooks/queries/use-control";
import { useCreateRun } from "@/hooks/queries/use-runs";
import { useSettings } from "@/hooks/queries/use-settings";
import { useDictation } from "@/hooks/use-dictation";
import { isWorking } from "@/lib/run-status";
import { useCancelWaiting } from "@/providers/cancel-waiting-provider";
import { useVoice } from "@/providers/voice-provider";

const MAX_LENGTH = 2000;
const CONTROL_MAX_LENGTH = 500;
const COUNTER_FROM = 0.9;

type Mode = "build" | "control";

interface ControlReply {
  text: string;
  failed: boolean;
}

/** The request input. In Build mode it starts a run; a `draft` pre-fills it and makes the run
 * build on the draft's version (remount, by changing the key, to apply a new draft). In Control
 * mode it reads a value or switches an output for a while, and shows and speaks the reply. */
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
  const [mode, setMode] = React.useState<Mode>("build");
  const [reply, setReply] = React.useState<ControlReply | null>(null);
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
  const control = useControl();
  const { output, outputSupported } = useVoice();
  const speakReplies = outputSupported && settings?.speak_results === true;
  const { runWithCancelWaiting } = useCancelWaiting();
  const inputId = React.useId();

  const building = mode === "build";
  const maxLength = building ? MAX_LENGTH : CONTROL_MAX_LENGTH;
  const trimmed = text.trim();
  const runInProgress = latestRunStatus !== null && isWorking(latestRunStatus);
  // Queries work during a run; the backend refuses an override then.
  const canSend =
    trimmed.length > 0 &&
    trimmed.length <= maxLength &&
    !sending &&
    !(building && runInProgress) &&
    !dictation.listening;

  const showReply = (next: ControlReply) => {
    setReply(next);
    if (speakReplies) output.speak(next.text);
  };

  const sendControl = async () => {
    setSending(true);
    setReply(null);
    try {
      const out = await control.mutateAsync(trimmed);
      setText("");
      setFromVoice(false);
      showReply({ text: out.reply, failed: false });
    } catch (e) {
      showReply({
        text: e instanceof Error ? e.message : "Could not send the command",
        failed: true,
      });
    } finally {
      setSending(false);
    }
  };

  const send = async () => {
    if (!canSend) return;
    if (!building) {
      await sendControl();
      return;
    }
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
      className="border-border bg-card flex flex-col gap-3 rounded-xl border p-3 shadow-sm shadow-black/20"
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
        placeholder={
          building
            ? "What should the board do?"
            : "Ask for a value, or switch an output for a while"
        }
        rows={3}
        className="min-h-24 border-white/5 bg-black/30 shadow-[inset_0_1px_3px_rgb(0_0_0/0.45)] dark:bg-black/30"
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
          {building && base && (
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
          {building && runInProgress && <span>A run is in progress.</span>}
          {text.length > maxLength * COUNTER_FROM && (
            <span
              className={
                trimmed.length > maxLength
                  ? "text-destructive tabular-nums"
                  : "tabular-nums"
              }
            >
              {text.length}/{maxLength}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <ProviderPicker disabled={runInProgress || sending} />
          <div
            role="group"
            aria-label="Mode"
            className="bg-background/60 border-border flex rounded-lg border p-0.5"
          >
            {(["build", "control"] as const).map((m) => (
              <Button
                key={m}
                type="button"
                size="sm"
                variant={mode === m ? "secondary" : "ghost"}
                aria-pressed={mode === m}
                disabled={sending}
                onClick={() => {
                  setMode(m);
                  setReply(null);
                  setError(null);
                }}
              >
                {m === "build" ? "Build" : "Control"}
              </Button>
            ))}
          </div>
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
      {reply && (
        <p
          role={reply.failed ? "alert" : "status"}
          aria-live="polite"
          className={
            reply.failed
              ? "text-destructive text-sm"
              : "text-foreground text-sm"
          }
        >
          {reply.text}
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
