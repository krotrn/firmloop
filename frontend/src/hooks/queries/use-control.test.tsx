import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useControl } from "@/hooks/queries/use-control";
import { controlService } from "@/services/control.service";

function Wrapper({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useControl", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the text and returns the reply", async () => {
    const reply = {
      intent: { kind: "unknown" as const },
      reply: "I can read a value.",
      executed: false,
    };
    const send = vi.spyOn(controlService, "send").mockResolvedValue(reply);
    const { result } = renderHook(() => useControl(), { wrapper: Wrapper });
    act(() => {
      result.current.mutate("hello");
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(send).toHaveBeenCalledWith("hello");
    expect(result.current.data).toEqual(reply);
  });
});
