import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RunStatusBadge } from "@/components/runs/run-status-badge";
import { statusTone } from "@/lib/status-tone";

const cases: Array<[string, string]> = [
  ["pending", "Queued"],
  ["understanding", "Understanding"],
  ["awaiting_answer", "Needs you"],
  ["awaiting_confirmation", "Needs you"],
  ["generating_tests", "Writing tests"],
  ["coding", "Coding"],
  ["checking", "Checking"],
  ["native_testing", "Testing"],
  ["building", "Building"],
  ["flashing", "Flashing"],
  ["verifying", "Verifying"],
  ["succeeded", "Succeeded"],
  ["failed", "Failed"],
  ["cancelled", "Cancelled"],
];

describe("RunStatusBadge", () => {
  it.each(cases)("labels %s as %s", (status, label) => {
    render(<RunStatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows unknown statuses as raw text", () => {
    render(<RunStatusBadge status="mystery" />);
    expect(screen.getByText("mystery")).toBeInTheDocument();
  });

  it("marks working statuses with the pulse and terminal ones without", () => {
    const { rerender } = render(<RunStatusBadge status="coding" />);
    expect(screen.getByText("Coding").className).toContain(
      "motion-safe:animate-pulse"
    );
    rerender(<RunStatusBadge status="succeeded" />);
    expect(screen.getByText("Succeeded").className).not.toContain(
      "animate-pulse"
    );
  });

  it("carries the tone of its status", () => {
    for (const status of [
      "coding",
      "awaiting_confirmation",
      "succeeded",
      "failed",
      "cancelled",
      "weird",
    ]) {
      const { unmount, container } = render(<RunStatusBadge status={status} />);
      const badge = container.querySelector("[data-tone]");
      expect(badge).toHaveAttribute("data-tone", statusTone(status));
      unmount();
    }
  });

  it("uses distinct tones for failure, waiting and success", () => {
    const { rerender, container } = render(<RunStatusBadge status="failed" />);
    expect(container.querySelector("[data-tone]")).toHaveAttribute(
      "data-tone",
      "failed"
    );
    rerender(<RunStatusBadge status="awaiting_answer" />);
    expect(container.querySelector("[data-tone]")).toHaveAttribute(
      "data-tone",
      "waiting"
    );
    rerender(<RunStatusBadge status="succeeded" />);
    expect(container.querySelector("[data-tone]")).toHaveAttribute(
      "data-tone",
      "ok"
    );
  });

  it("treats prototype keys as unknown statuses", () => {
    render(<RunStatusBadge status="constructor" />);
    const el = screen.getByText("constructor");
    expect(el).toHaveAttribute("data-tone", "idle");
    expect(el.className).not.toContain("animate-pulse");
  });
});
