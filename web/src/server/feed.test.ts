import { describe, expect, it } from "vitest";

import { atomFeed } from "./feed";

describe(atomFeed, () => {
  it("lists incidents newest first with escaped text", () => {
    const xml = atomFeed({
      incidents: [
        {
          id: "i1",
          resolvedAt: null,
          startedAt: Date.UTC(2026, 10, 1),
          status: "open",
          title: "API <down> & out",
          updates: [
            {
              createdAt: Date.UTC(2026, 10, 1),
              message: "Looking",
              status: "open",
            },
            {
              createdAt: Date.UTC(2026, 10, 2),
              message: "Fixed?",
              status: "resolved",
            },
          ],
        },
      ],
      pageUrl: "https://status.acme.com",
      title: "Acme & Co",
    });
    expect(xml).toContain("<title>Acme &amp; Co</title>");
    expect(xml).toContain("<title>API &lt;down&gt; &amp; out</title>");
    expect(xml).toContain("<updated>2026-11-02T00:00:00.000Z</updated>");
    expect(xml).toContain('<link href="https://status.acme.com"/>');
    expect(xml.indexOf("Fixed?")).toBeLessThan(xml.indexOf("Looking"));
  });

  it("is a valid empty feed without incidents", () => {
    const xml = atomFeed({ incidents: [], pageUrl: "https://x", title: "X" });
    expect(xml).toMatch(
      /^<\?xml[^>]+\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/u
    );
    expect(xml).not.toContain("<entry>");
  });
});
