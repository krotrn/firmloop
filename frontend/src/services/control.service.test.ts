import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/fetcher";
import { controlService } from "@/services/control.service";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("controlService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the command text", async () => {
    const reply = {
      intent: { kind: "query", channel: "temp" },
      reply: "temp is 31.5 °C.",
      executed: false,
    };
    const fetchMock = vi.fn().mockResolvedValue(json(reply));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      controlService.send("what's the temperature?")
    ).resolves.toEqual(reply);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8000/api/control");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      text: "what's the temperature?",
    });
  });

  it("throws ApiError with the server's code", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          json(
            { error: { code: "RUN_ACTIVE", message: "busy", details: {} } },
            409
          )
        )
    );
    await expect(controlService.send("fan off")).rejects.toMatchObject({
      constructor: ApiError,
      code: "RUN_ACTIVE",
    });
  });
});
