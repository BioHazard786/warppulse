import { describe, expect, it } from "vitest";

import { badgeSvg } from "./badge";

describe(badgeSvg, () => {
  it("renders an accessible SVG with the overall state", () => {
    const svg = badgeSvg("status", "operational");
    expect(svg).toContain("<svg");
    expect(svg).toContain('aria-label="status: operational"');
    expect(svg).toContain("#22c55e");
  });

  it("escapes text", () => {
    expect(badgeSvg("<x>", "outage")).toContain("&lt;x&gt;");
  });
});
