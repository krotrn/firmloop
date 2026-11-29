import { describe, expect, it } from "vitest";

import { spokenResult } from "@/lib/voice/messages";

const finished = (over: Record<string, unknown>) => ({
  status: "succeeded",
  version: { id: "v3", number: 3 },
  tests_passed: 14,
  tests_total: 14,
  ...over,
});

describe("spokenResult", () => {
  it("announces a success with the tests and the version", () => {
    expect(spokenResult(finished({}))).toBe(
      "Done. All 14 tests passed. Version 3 is on your board."
    );
  });

  it("announces a deploy that has no test count", () => {
    expect(
      spokenResult(finished({ tests_passed: null, tests_total: null }))
    ).toBe("Done. Version 3 is on your board.");
  });

  it("announces a failure with the tests that passed", () => {
    expect(
      spokenResult(
        finished({ status: "failed", version: null, tests_passed: 9 })
      )
    ).toBe("The run failed. 9 of 14 tests passed. Your board is unchanged.");
  });

  it("announces a failure before any test ran", () => {
    expect(
      spokenResult(
        finished({
          status: "failed",
          version: null,
          tests_passed: null,
          tests_total: null,
        })
      )
    ).toBe("The run failed. Your board is unchanged.");
  });

  it("says nothing for a cancelled run", () => {
    expect(spokenResult(finished({ status: "cancelled" }))).toBeNull();
  });
});
