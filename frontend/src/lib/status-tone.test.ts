import { describe, expect, it } from "vitest";

import { WAITING_STATUSES, WORKING_STATUSES } from "@/lib/run-status";
import {
  TONE_BADGE,
  TONE_DOT,
  TONE_TEXT,
  statusTone,
  type StatusTone,
} from "@/lib/status-tone";

const TONES: StatusTone[] = [
  "ok",
  "live",
  "waiting",
  "failed",
  "cancelled",
  "idle",
];

describe("statusTone", () => {
  it.each(WORKING_STATUSES)("%s is live", (s) => {
    expect(statusTone(s)).toBe("live");
  });

  it.each(WAITING_STATUSES)("%s is waiting", (s) => {
    expect(statusTone(s)).toBe("waiting");
  });

  it("maps terminal statuses", () => {
    expect(statusTone("succeeded")).toBe("ok");
    expect(statusTone("failed")).toBe("failed");
    expect(statusTone("cancelled")).toBe("cancelled");
  });

  it.each([null, undefined, "", "something_new"])("%j is idle", (s) => {
    expect(statusTone(s)).toBe("idle");
  });
});

describe("tone class maps", () => {
  it.each(TONES)("%s has dot, badge and text classes", (tone) => {
    expect(TONE_DOT[tone]).not.toBe("");
    expect(TONE_BADGE[tone]).not.toBe("");
    expect(TONE_TEXT[tone]).not.toBe("");
  });

  it("only the live dot pulses, and only with motion allowed", () => {
    expect(TONE_DOT.live).toContain("motion-safe:animate-pulse");
    for (const tone of TONES.filter((t) => t !== "live")) {
      expect(TONE_DOT[tone]).not.toContain("animate-");
    }
  });
});
