import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SessionPage from "@/app/sessions/[id]/page";
import { SessionWorkspace } from "@/components/workspace/session-workspace";
import { ApiError } from "@/lib/fetcher";
import { CancelWaitingProvider } from "@/providers/cancel-waiting-provider";
import { EventsProvider } from "@/providers/events-provider";
import { VoiceProvider } from "@/providers/voice-provider";
import { deviceService, type DeviceStatus } from "@/services/device.service";
import { settingsService } from "@/services/settings.service";
import { hardwareService } from "@/services/hardware.service";
import { runsService, type Run } from "@/services/runs.service";
import * as versionsService from "@/services/session-versions.service";
import { sessionsService, type Session } from "@/services/sessions.service";
import { FakeWebSocket } from "../../../tests/fake-websocket";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const TS = "2026-01-01T00:00:00Z";

// The run history is the only unordered list; the step timeline is an ordered one.
const getHistoryList = (): HTMLElement => {
  const found = screen
    .getAllByRole("list")
    .find((element) => element.tagName === "UL");
  if (!found) throw new Error("run history list not found");
  return found;
};
const findHistoryList = () => waitFor(getHistoryList);

const session = (over: Partial<Session> = {}): Session => ({
  id: "s1",
  title: "Fan control",
  archived: false,
  current_version: { id: "v1", number: 3 },
  last_run: null,
  created_at: TS,
  updated_at: TS,
  ...over,
});

const run = (id: string, over: Partial<Run> = {}): Run =>
  ({
    id,
    session_id: "s1",
    kind: "request",
    input_mode: "text",
    request_text: `Request ${id}`,
    status: "succeeded",
    started_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    finished_at: null,
    result_version: null,
    target_version: null,
    base_version: null,
    failure: null,
    attempts: [],
    ...over,
  }) as unknown as Run;

const virtualDevice: DeviceStatus = {
  mode: "virtual",
  connected: true,
  busy: false,
  running_version: null,
};

function mockData({
  sessionData = session(),
  runs = [] as Run[],
  device = virtualDevice,
}: {
  sessionData?: Session;
  runs?: Run[];
  device?: DeviceStatus;
} = {}) {
  return {
    getSession: vi
      .spyOn(sessionsService, "getSession")
      .mockResolvedValue(sessionData),
    listRuns: vi
      .spyOn(runsService, "listSessionRuns")
      .mockResolvedValue({ items: runs, next_cursor: null }),
    getDevice: vi.spyOn(deviceService, "getDevice").mockResolvedValue(device),
    listVersions: vi
      .spyOn(versionsService, "listSessionVersions")
      .mockResolvedValue({ items: [], next_cursor: null }),
    getSettings: vi.spyOn(settingsService, "getSettings").mockResolvedValue({
      auto_approve: false,
      available_providers: ["gemini", "chat"],
      device_mode: "virtual",
      llm_fallback_provider: null,
      llm_model: "gemini-test",
      llm_provider: "gemini",
      max_attempts: 5,
      speak_results: false,
      voice_input_enabled: true,
    }),
  };
}

function renderWorkspace(id = "s1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <EventsProvider>
        <CancelWaitingProvider>
          <VoiceProvider>
            <SessionWorkspace id={id} />
          </VoiceProvider>
        </CancelWaitingProvider>
      </EventsProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(hardwareService, "getHardware").mockResolvedValue({
    components: [],
    channels: [],
  });
  push.mockReset();
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const textbox = () => screen.getByRole("textbox", { name: "Request" });
const sendButton = () => screen.getByRole("button", { name: "Send" });

describe("SessionWorkspace header", () => {
  it("shows a skeleton, then the title, version and device line", async () => {
    mockData();
    renderWorkspace();
    expect(
      screen.getByRole("status", { name: "Loading session" })
    ).toBeVisible();

    expect(
      await screen.findByRole("heading", { name: /Fan control/ })
    ).toBeVisible();
    expect(screen.getByText("v3")).toBeVisible();
    expect(await screen.findByText("virtual")).toBeVisible();
    expect(screen.getByText("connected")).toBeVisible();
    expect(screen.getByText("Board: no program")).toBeVisible();
  });

  it("shows No version yet and the port only in real mode", async () => {
    mockData({
      sessionData: session({ current_version: null }),
      device: {
        mode: "real",
        busy: false,
        connected: false,
        port: "/dev/ttyUSB0",
        running_version: null,
      },
    });
    renderWorkspace();
    expect(await screen.findByText("No version yet")).toBeVisible();
    expect(await screen.findByText("real")).toBeVisible();
    expect(screen.getByText("disconnected")).toBeVisible();
    expect(screen.getByText("/dev/ttyUSB0")).toBeVisible();
  });

  it("does not show the port in virtual mode", async () => {
    mockData({ device: { ...virtualDevice, port: "/dev/ttyUSB0" } });
    renderWorkspace();
    await screen.findByText("virtual");
    expect(screen.queryByText("/dev/ttyUSB0")).toBeNull();
  });

  it("shows a muted message when the device status fails", async () => {
    mockData();
    vi.spyOn(deviceService, "getDevice").mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom")
    );
    renderWorkspace();
    expect(await screen.findByText("Device status unavailable")).toBeVisible();
    expect(screen.getByRole("heading", { name: /Fan control/ })).toBeVisible();
  });

  it("updates the device line from a device.status event", async () => {
    mockData();
    renderWorkspace();
    await screen.findByText("virtual");

    act(() => {
      FakeWebSocket.last.receive({
        type: "device.status",
        ts: TS,
        status: { mode: "real", connected: true, port: "/dev/ttyACM0" },
      });
    });
    expect(await screen.findByText("real")).toBeVisible();
    expect(screen.getByText("/dev/ttyACM0")).toBeVisible();
  });
});

describe("SessionWorkspace load states", () => {
  it("shows Session not found with a link back on 404", async () => {
    mockData();
    vi.spyOn(sessionsService, "getSession").mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "no session")
    );
    renderWorkspace();
    expect(
      await screen.findByRole("heading", { name: "Session not found" })
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to sessions" })
    ).toHaveAttribute("href", "/");
  });

  it("shows the message with Retry on other errors", async () => {
    const data = mockData();
    data.getSession
      .mockRejectedValueOnce(new ApiError(400, "VALIDATION", "Bad request"))
      .mockResolvedValueOnce(session());
    renderWorkspace();
    expect(await screen.findByRole("alert")).toHaveTextContent("Bad request");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("heading", { name: /Fan control/ })
    ).toBeVisible();
  });
});

describe("board-owner notice", () => {
  it("names another session's version and links to it", async () => {
    mockData({
      device: {
        ...virtualDevice,
        running_version: {
          id: "v9",
          number: 2,
          session_id: "s2",
          session_title: "Heater",
        },
      },
    });
    renderWorkspace();
    const text = await screen.findByText(/Board runs/);
    expect(text).toHaveAttribute("role", "status");
    expect(text).toHaveTextContent(
      "Board runs Heater v2. The next deploy will replace it."
    );
    expect(screen.getByRole("link", { name: "Heater v2" })).toHaveAttribute(
      "href",
      "/sessions/s2"
    );
  });

  it("falls back to another session when the title and number are missing", async () => {
    mockData({
      device: {
        ...virtualDevice,
        running_version: {
          id: "v9",
          number: null,
          session_id: "s2",
          session_title: null,
        },
      },
    });
    renderWorkspace();
    expect(await screen.findByText(/Board runs/)).toHaveTextContent(
      "Board runs another session. The next deploy will replace it."
    );
  });

  it("is hidden when the board runs this session or nothing", async () => {
    mockData({
      device: {
        ...virtualDevice,
        running_version: {
          id: "v1",
          number: 3,
          session_id: "s1",
          session_title: "Fan control",
        },
      },
    });
    renderWorkspace();
    await screen.findByText("virtual");
    expect(screen.queryByText(/Board runs/)).toBeNull();
  });
});

describe("request box", () => {
  it("sends a text request, clears the box and follows the newest run", async () => {
    mockData();
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue(run("r1"));
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });

    expect(textbox()).toHaveAttribute(
      "placeholder",
      "What should the board do?"
    );
    expect(sendButton()).toBeDisabled();
    await userEvent.type(textbox(), "  blink the led  ");
    await userEvent.click(sendButton());

    await waitFor(() => expect(textbox()).toHaveValue(""));
    expect(create).toHaveBeenCalledWith("s1", {
      request_text: "blink the led",
      input_mode: "text",
      cancel_waiting: false,
    });
  });

  it("sends with Ctrl+Enter", async () => {
    mockData();
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue(run("r1"));
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });

    await userEvent.type(textbox(), "go{Control>}{Enter}{/Control}");
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  });

  it("keeps the text and shows the message when the run is rejected", async () => {
    mockData();
    vi.spyOn(runsService, "createRun").mockRejectedValue(
      new ApiError(409, "RUN_ACTIVE", "A run is already active")
    );
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });

    await userEvent.type(textbox(), "go");
    await userEvent.click(sendButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A run is already active"
    );
    expect(textbox()).toHaveValue("go");
  });

  it("keeps the text without an error when the user keeps waiting", async () => {
    mockData();
    const create = vi.spyOn(runsService, "createRun").mockRejectedValue(
      new ApiError(409, "RUN_WAITING", "A run is waiting", {
        session_id: "s2",
      })
    );
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });

    await userEvent.type(textbox(), "go");
    await userEvent.click(sendButton());
    await userEvent.click(
      await screen.findByRole("button", { name: "Keep waiting" })
    );

    await waitFor(() => expect(sendButton()).toBeEnabled());
    expect(textbox()).toHaveValue("go");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("resends with cancel_waiting after the user confirms", async () => {
    mockData();
    const create = vi
      .spyOn(runsService, "createRun")
      .mockRejectedValueOnce(
        new ApiError(409, "RUN_WAITING", "A run is waiting", {
          session_id: "s2",
        })
      )
      .mockResolvedValueOnce(run("r1"));
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });

    await userEvent.type(textbox(), "go");
    await userEvent.click(sendButton());
    await userEvent.click(
      await screen.findByRole("button", { name: "Cancel it and continue" })
    );
    await waitFor(() => expect(textbox()).toHaveValue(""));
    expect(create).toHaveBeenLastCalledWith(
      "s1",
      expect.objectContaining({ cancel_waiting: true })
    );
  });

  it("is disabled with a hint while the latest run is working", async () => {
    mockData({ runs: [run("r2", { status: "coding" }), run("r1")] });
    renderWorkspace();
    expect(await screen.findByText("A run is in progress.")).toBeVisible();
    await userEvent.type(textbox(), "more");
    expect(sendButton()).toBeDisabled();
  });

  it("is enabled when the latest run is waiting for the user", async () => {
    mockData({ runs: [run("r1", { status: "awaiting_answer" })] });
    renderWorkspace();
    await findHistoryList();
    await userEvent.type(textbox(), "answer");
    expect(sendButton()).toBeEnabled();
    expect(screen.queryByText("A run is in progress.")).toBeNull();
  });

  it("shows the counter only above 1800 characters and blocks above 2000", async () => {
    mockData();
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });

    fireChange(textbox(), "a".repeat(1800));
    expect(screen.queryByText(/\/2000/)).toBeNull();
    fireChange(textbox(), "a".repeat(1801));
    expect(screen.getByText("1801/2000")).toBeVisible();
    expect(sendButton()).toBeEnabled();
    fireChange(textbox(), "a".repeat(2001));
    expect(screen.getByText("2001/2000")).toBeVisible();
    expect(sendButton()).toBeDisabled();
  });
});

function fireChange(element: HTMLElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value"
  )?.set;
  act(() => {
    setter?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("run history and run panel", () => {
  const runs = [
    run("r4", { status: "building" }),
    run("r3", {
      kind: "rollback",
      request_text: null,
      base_version: { id: "v2", number: 2 },
      target_version: { id: "v1", number: 1 },
      status: "succeeded",
      result_version: { id: "v1", number: 1, status: "promoted" },
    }),
    run("r2", { kind: "manual", request_text: null, status: "failed" }),
    run("r1", { status: "cancelled" }),
  ];

  it("labels request, rollback and manual runs, newest first", async () => {
    mockData({ runs });
    renderWorkspace();
    const list = await findHistoryList();
    const rows = within(list).getAllByRole("button");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent("Request r4");
    expect(rows[1]).toHaveTextContent("Deploy v1");
    expect(rows[1]).not.toHaveTextContent("v2");
    expect(rows[2]).toHaveTextContent("Manual edit");
    expect(rows[3]).toHaveTextContent("Request r1");
    expect(within(rows[3]!).getByText("5 minutes ago")).toHaveAttribute(
      "title",
      new Date(runs[3]!.started_at).toLocaleString()
    );
  });

  it("labels a deploy without a version number", async () => {
    mockData({
      runs: [run("r1", { kind: "rollback", request_text: null })],
    });
    renderWorkspace();
    const list = await findHistoryList();
    expect(within(list).getByRole("button")).toHaveTextContent(/^Deploy/);
    expect(within(list).getByRole("button")).not.toHaveTextContent(/Deploy v/);
  });

  it("shows the empty message when there are no runs", async () => {
    mockData();
    renderWorkspace();
    expect(
      await screen.findByText("No runs yet. Describe what the board should do.")
    ).toBeVisible();
  });

  it("selects the newest run and pins an older one until the newest is clicked", async () => {
    mockData({ runs });
    vi.spyOn(runsService, "createRun").mockResolvedValue(run("r5"));
    renderWorkspace();
    const list = await findHistoryList();
    const row = (name: string) =>
      within(list).getByRole("button", { name: new RegExp(name) });

    expect(row("Request r4")).toHaveAttribute("aria-current", "true");

    await userEvent.click(row("Request r1"));
    expect(row("Request r1")).toHaveAttribute("aria-current", "true");
    expect(row("Request r4")).not.toHaveAttribute("aria-current");

    await userEvent.click(row("Request r4"));
    expect(row("Request r4")).toHaveAttribute("aria-current", "true");
  });

  it("returns to the newest run after a send", async () => {
    const finished = [run("r2"), run("r1")];
    mockData({ runs: finished });
    vi.spyOn(runsService, "createRun").mockResolvedValue(run("r3"));
    renderWorkspace();
    const list = await findHistoryList();
    await userEvent.click(
      within(list).getByRole("button", { name: /Request r1/ })
    );
    expect(
      within(list).getByRole("button", { name: /Request r1/ })
    ).toHaveAttribute("aria-current", "true");

    await userEvent.type(textbox(), "next");
    await userEvent.click(sendButton());
    await waitFor(() =>
      expect(
        within(list).getByRole("button", { name: /Request r2/ })
      ).toHaveAttribute("aria-current", "true")
    );
  });

  it("loads more runs with the cursor", async () => {
    const data = mockData();
    data.listRuns
      .mockResolvedValueOnce({ items: [run("r2")], next_cursor: "c1" })
      .mockResolvedValueOnce({ items: [run("r1")], next_cursor: null });
    renderWorkspace();
    await userEvent.click(
      await screen.findByRole("button", { name: "Load more" })
    );
    expect(await findHistoryList()).toHaveTextContent("Request r1");
    expect(data.listRuns).toHaveBeenLastCalledWith("s1", { cursor: "c1" });
  });

  it("shows an error with Retry when the runs fail", async () => {
    const data = mockData();
    data.listRuns
      .mockRejectedValueOnce(new ApiError(500, "INTERNAL", "Runs exploded"))
      .mockResolvedValueOnce({ items: [run("r1")], next_cursor: null });
    renderWorkspace();
    expect(await screen.findByText("Runs exploded")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await findHistoryList()).toHaveTextContent("Request r1");
  });

  it("shows the selected run's summary with Cancel while it is not terminal", async () => {
    mockData({ runs: [run("r1", { status: "coding" })] });
    const cancel = vi
      .spyOn(runsService, "cancelRun")
      .mockResolvedValue(run("r1", { status: "cancelled" }));
    renderWorkspace();

    const tab = await screen.findByRole("tab", { name: "Run" });
    expect(tab).toHaveAttribute("aria-selected", "true");
    const cancelButton = await screen.findByRole("button", { name: "Cancel" });
    await userEvent.click(cancelButton);
    expect(cancel).toHaveBeenCalledWith("r1");
  });

  it("shows failure details and no Cancel for a failed run", async () => {
    mockData({
      runs: [
        run("r1", {
          status: "failed",
          finished_at: new Date().toISOString(),
          failure: {
            code: "BUILD_FAILED",
            message: "Compile error",
            details: {},
          },
        }),
      ],
    });
    renderWorkspace();
    expect(await screen.findByText("Compile error")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.getByText("Finished")).toBeVisible();
  });

  it("explains the other tabs", async () => {
    mockData();
    renderWorkspace();
    await screen.findByRole("tab", { name: "Code" });
    await userEvent.click(screen.getByRole("tab", { name: "Code" }));
    expect(
      await screen.findByText("Code appears here once a run writes it.")
    ).toBeVisible();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Run",
      "Code",
      "Tests",
    ]);
  });
});

describe("live updates", () => {
  const runStatus = (sessionId: string) => ({
    type: "run.status",
    ts: TS,
    run_id: "r1",
    session_id: sessionId,
    status: "coding",
    previous_status: null,
  });

  it("refetches runs for this session's events only", async () => {
    const data = mockData({ runs: [run("r1", { status: "pending" })] });
    renderWorkspace();
    await findHistoryList();
    const runCalls = data.listRuns.mock.calls.length;
    const sessionCalls = data.getSession.mock.calls.length;

    act(() => FakeWebSocket.last.receive(runStatus("other")));
    await act(async () => {});
    expect(data.listRuns.mock.calls.length).toBe(runCalls);

    data.listRuns.mockResolvedValue({
      items: [run("r1", { status: "coding" })],
      next_cursor: null,
    });
    act(() => FakeWebSocket.last.receive(runStatus("s1")));
    await waitFor(() =>
      expect(data.listRuns.mock.calls.length).toBeGreaterThan(runCalls)
    );
    expect(data.getSession.mock.calls.length).toBeGreaterThan(sessionCalls);
    expect(await screen.findAllByText("Coding")).not.toHaveLength(0);
  });

  it("subscribes to the session", async () => {
    mockData();
    renderWorkspace();
    await screen.findByRole("heading", { name: /Fan control/ });
    act(() => FakeWebSocket.last.open());
    expect(FakeWebSocket.last.sentMessages).toContainEqual({
      type: "subscribe",
      session_id: "s1",
    });
  });
});

describe("rename", () => {
  const open = async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: /Rename session/ })
    );
    return screen.getByRole("textbox", { name: "Session title" });
  };

  it("saves a changed title with Enter", async () => {
    mockData();
    const update = vi
      .spyOn(sessionsService, "updateSession")
      .mockResolvedValue(session({ title: "Heater" }));
    renderWorkspace();
    const input = await open();
    vi.spyOn(sessionsService, "getSession").mockResolvedValue(
      session({ title: "Heater" })
    );
    expect(input).toHaveValue("Fan control");

    await userEvent.clear(input);
    await userEvent.type(input, "  Heater  {Enter}");
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("s1", { title: "Heater" })
    );
    expect(
      await screen.findByRole("heading", { name: /Heater/ })
    ).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Session title" })).toBeNull();
  });

  it("saves on blur", async () => {
    mockData();
    const update = vi
      .spyOn(sessionsService, "updateSession")
      .mockResolvedValue(session({ title: "Heater" }));
    renderWorkspace();
    const input = await open();
    await userEvent.clear(input);
    await userEvent.type(input, "Heater");
    await userEvent.tab();
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  });

  it("cancels with Escape without saving", async () => {
    mockData();
    const update = vi.spyOn(sessionsService, "updateSession");
    renderWorkspace();
    const input = await open();
    await userEvent.type(input, "zzz{Escape}");
    expect(screen.queryByRole("textbox", { name: "Session title" })).toBeNull();
    expect(screen.getByRole("heading", { name: /Fan control/ })).toBeVisible();
    expect(update).not.toHaveBeenCalled();
  });

  it("does not save an empty or unchanged title", async () => {
    mockData();
    const update = vi.spyOn(sessionsService, "updateSession");
    renderWorkspace();
    let input = await open();
    await userEvent.clear(input);
    await userEvent.type(input, "   {Enter}");
    expect(screen.queryByRole("textbox", { name: "Session title" })).toBeNull();

    input = await open();
    await userEvent.type(input, "{Enter}");
    expect(update).not.toHaveBeenCalled();
  });

  it("shows a save error inline and keeps editing", async () => {
    mockData();
    vi.spyOn(sessionsService, "updateSession").mockRejectedValue(
      new ApiError(422, "VALIDATION", "Title is invalid")
    );
    renderWorkspace();
    const input = await open();
    await userEvent.type(input, "!{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Title is invalid"
    );
    expect(screen.getByRole("textbox", { name: "Session title" })).toHaveValue(
      "Fan control!"
    );
  });
});

describe("rename retry", () => {
  it("does not resend a failed value on a later blur", async () => {
    mockData();
    const update = vi
      .spyOn(sessionsService, "updateSession")
      .mockRejectedValue(new ApiError(422, "VALIDATION", "Title is invalid"));
    renderWorkspace();
    await userEvent.click(
      await screen.findByRole("button", { name: /Rename session/ })
    );
    const input = screen.getByRole("textbox", { name: "Session title" });
    await userEvent.type(input, "!{Enter}");
    await screen.findByRole("alert");
    expect(update).toHaveBeenCalledTimes(1);

    await userEvent.tab();
    await userEvent.click(input);
    await userEvent.tab();
    expect(update).toHaveBeenCalledTimes(1);

    await userEvent.click(input);
    await userEvent.type(input, "?{Enter}");
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
  });
});

describe("archive", () => {
  const openDialog = async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Session actions" })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Archive session" })
    );
    return screen.findByRole("dialog");
  };

  it("confirms, archives and returns to the sessions list", async () => {
    mockData();
    const archive = vi
      .spyOn(sessionsService, "archiveSession")
      .mockResolvedValue(undefined);
    renderWorkspace();
    const dialog = await openDialog();
    expect(within(dialog).getByText("Archive this session?")).toBeVisible();
    expect(
      within(dialog).getByText(
        "It leaves the sessions list. Its versions stay."
      )
    ).toBeVisible();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Archive" })
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(archive).toHaveBeenCalledWith("s1");
  });

  it("does nothing when cancelled", async () => {
    mockData();
    const archive = vi.spyOn(sessionsService, "archiveSession");
    renderWorkspace();
    const dialog = await openDialog();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(archive).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the error in the dialog and stays on the page", async () => {
    mockData();
    vi.spyOn(sessionsService, "archiveSession").mockRejectedValue(
      new ApiError(500, "INTERNAL", "Could not archive")
    );
    renderWorkspace();
    const dialog = await openDialog();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Archive" })
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not archive"
    );
    expect(push).not.toHaveBeenCalled();
  });
});

describe("switching sessions", () => {
  it("resets the draft and the selection when the id changes", async () => {
    mockData({ runs: [run("r2"), run("r1")] });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const tree = async (id: string) => (
      <QueryClientProvider client={queryClient}>
        <EventsProvider>
          <CancelWaitingProvider>
            <VoiceProvider>
              {await SessionPage({ params: Promise.resolve({ id }) })}
            </VoiceProvider>
          </CancelWaitingProvider>
        </EventsProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(await tree("s1"));
    const list = await findHistoryList();
    await userEvent.type(textbox(), "draft");
    await userEvent.click(
      within(list).getByRole("button", { name: /Request r1/ })
    );

    mockData({
      sessionData: session({ id: "s2", title: "Heater" }),
      runs: [run("r2"), run("r1")],
    });
    rerender(await tree("s2"));
    expect(
      await screen.findByRole("heading", { name: /Heater/ })
    ).toBeVisible();
    expect(textbox()).toHaveValue("");
    // Both runs are still listed, so only a fresh mount explains the selection moving back.
    const runs = within(await findHistoryList());
    expect(runs.getByRole("button", { name: /Request r2/ })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(
      runs.getByRole("button", { name: /Request r1/ })
    ).not.toHaveAttribute("aria-current");
  });

  it("follows the newest run when the pinned run leaves the list", async () => {
    const data = mockData({ runs: [run("r2"), run("r1")] });
    renderWorkspace();
    const list = await findHistoryList();
    await userEvent.click(
      within(list).getByRole("button", { name: /Request r1/ })
    );

    data.listRuns.mockResolvedValue({ items: [run("r2")], next_cursor: null });
    act(() =>
      FakeWebSocket.last.receive({
        type: "run.status",
        ts: TS,
        run_id: "r2",
        session_id: "s1",
        status: "succeeded",
        previous_status: null,
      })
    );
    await waitFor(() =>
      expect(within(getHistoryList()).getAllByRole("listitem")).toHaveLength(1)
    );

    data.listRuns.mockResolvedValue({
      items: [run("r2"), run("r1")],
      next_cursor: null,
    });
    act(() =>
      FakeWebSocket.last.receive({
        type: "run.status",
        ts: TS,
        run_id: "r2",
        session_id: "s1",
        status: "succeeded",
        previous_status: null,
      })
    );
    await waitFor(() =>
      expect(within(getHistoryList()).getAllByRole("listitem")).toHaveLength(2)
    );
    expect(
      within(getHistoryList()).getByRole("button", {
        name: /Request r2/,
      })
    ).toHaveAttribute("aria-current", "true");
  });
});

describe("spec card and board pane", () => {
  beforeEach(() => {
    vi.spyOn(hardwareService, "getHardware").mockResolvedValue({
      components: [],
      channels: [
        {
          id: "temp",
          kind: "sensor",
          type: "float",
          unit: "°C",
          range: [-10, 50],
          resolution: 0.1,
          neutral: 20,
          default_hysteresis: null,
          injectable: true,
        },
      ],
    });
  });

  it("shows the selected run's question in the left column", async () => {
    mockData({
      runs: [
        run("r1", {
          status: "awaiting_answer",
          question: { question: "Which fan?", reason: "Two are wired." },
        }),
      ],
    });
    renderWorkspace();
    expect(await screen.findByText("Which fan?")).toBeVisible();
  });

  it("shows runs, versions and the board without clicking a tab", async () => {
    mockData();
    renderWorkspace();
    const side = await screen.findByRole("complementary", {
      name: "Runs and versions",
    });
    expect(
      within(side).getByRole("heading", { name: "Versions" })
    ).toBeInTheDocument();
    const board = screen.getByRole("complementary", { name: "Board" });
    expect(
      await within(board).findByText("Waiting for telemetry…")
    ).toBeInTheDocument();
    expect(
      (await within(board).findAllByLabelText("temp")).length
    ).toBeGreaterThan(0);
    expect(screen.getByRole("region", { name: "Run" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Versions" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Device" })).toBeNull();
  });

  it("board pane shows the empty state when device details are missing", async () => {
    mockData();
    vi.spyOn(deviceService, "getDevice").mockRejectedValue(
      new ApiError(500, "INTERNAL", "boom")
    );
    renderWorkspace();
    const board = await screen.findByRole("complementary", { name: "Board" });
    expect(
      await within(board).findByText("No device details")
    ).toBeInTheDocument();
  });

  const confirmedSpec = {
    summary: "Fan on when hot",
    rules: [],
    scenarios: [
      {
        id: "s1",
        title: "Hot room",
        given: {},
        steps: [{ at_ms: 0, set: { temp: 30 }, expect: [] }],
      },
    ],
  };

  it("a confirmed spec starts collapsed and opens on click", async () => {
    mockData({
      runs: [
        run("r1", {
          confirmed_spec: confirmedSpec,
          boundaries: [],
        } as Partial<Run>),
      ],
    });
    renderWorkspace();
    const show = await screen.findByRole("button", { name: "Show spec" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Hot room")).toBeNull();
    await userEvent.click(show);
    expect(screen.getByText("Hot room")).toBeVisible();
  });

  it("spec waiting for confirmation is expanded, then collapses once confirmed", async () => {
    const data = mockData({
      runs: [
        run("r1", {
          status: "awaiting_confirmation",
          proposed_spec: confirmedSpec,
          confirmed_spec: null,
          boundaries: [],
          spec_diff: null,
        } as Partial<Run>),
      ],
    });
    renderWorkspace();
    expect(
      await screen.findByRole("button", { name: "Confirm" })
    ).toBeVisible();
    expect(screen.getByText("Hot room")).toBeVisible();

    data.listRuns.mockResolvedValue({
      items: [
        run("r1", {
          status: "coding",
          proposed_spec: null,
          confirmed_spec: confirmedSpec,
          boundaries: [],
        } as Partial<Run>),
      ],
      next_cursor: null,
    });
    act(() =>
      FakeWebSocket.last.receive({
        type: "run.status",
        ts: TS,
        run_id: "r1",
        session_id: "s1",
        status: "coding",
        previous_status: "awaiting_confirmation",
      })
    );
    const show = await screen.findByRole("button", { name: "Show spec" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });
});

describe("fix a failed deploy with a follow-up", () => {
  const failedDeploy = run("r7", {
    kind: "rollback",
    request_text: null,
    status: "failed",
    base_version: { id: "v2", number: 2 },
    target_version: { id: "v1", number: 1 },
    failure: {
      code: "VERIFY_FAILED",
      message: "b:r1:hi: expected fan == true within 200 ms after 1000 ms",
      details: {},
    },
  });

  it("pre-fills the request box and sends the run on the deployed version", async () => {
    mockData({ runs: [failedDeploy] });
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue(run("r8"));
    renderWorkspace();

    await userEvent.click(
      await screen.findByRole("button", { name: "Fix with a follow-up" })
    );

    await waitFor(() => expect(textbox()).toHaveFocus());
    expect((textbox() as HTMLTextAreaElement).value).toContain(
      "b:r1:hi: expected fan == true within 200 ms after 1000 ms"
    );
    expect(screen.getByText(/Builds on v1/)).toBeInTheDocument();
    await userEvent.click(sendButton());

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({ base_version_id: "v1" })
      )
    );
    await waitFor(() => expect(textbox()).toHaveValue(""));
    expect(screen.queryByText(/Builds on v1/)).not.toBeInTheDocument();
  });

  it("builds on the current version once the base is cleared", async () => {
    mockData({ runs: [failedDeploy] });
    const create = vi
      .spyOn(runsService, "createRun")
      .mockResolvedValue(run("r8"));
    renderWorkspace();

    await userEvent.click(
      await screen.findByRole("button", { name: "Fix with a follow-up" })
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Build on the current version instead",
      })
    );
    await userEvent.click(sendButton());

    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![1]).not.toHaveProperty("base_version_id");
  });
});
