// Atom feed of a status page's incidents, for RSS readers and Slack/Teams feed apps.
interface FeedIncident {
  id: string;
  resolvedAt: number | null;
  startedAt: number;
  status: string;
  title: string;
  updates: { createdAt: number; message: string; status: string }[];
}

const XML_ESCAPES: Record<string, string> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&apos;",
  "<": "&lt;",
  ">": "&gt;",
};
const esc = (s: string) => s.replaceAll(/[&<>"']/gu, (c) => XML_ESCAPES[c]);
const iso = (ms: number) => new Date(ms).toISOString();

export const atomFeed = ({
  incidents,
  pageUrl,
  title,
}: {
  incidents: FeedIncident[];
  pageUrl: string;
  title: string;
}) => {
  const entries = incidents.map((inc) => {
    const updates = inc.updates.toSorted((a, b) => b.createdAt - a.createdAt);
    const updated = updates[0]?.createdAt ?? inc.startedAt;
    const content = updates
      .map((u) => `[${u.status}] ${iso(u.createdAt)}: ${u.message}`)
      .join("\n");
    return `  <entry>
    <id>${esc(`${pageUrl}#incident-${inc.id}`)}</id>
    <title>${esc(inc.title)}</title>
    <updated>${iso(updated)}</updated>
    <link href="${esc(pageUrl)}"/>
    <content type="text">${esc(content)}</content>
  </entry>`;
  });
  const updated = Math.max(
    0,
    ...incidents.flatMap((i) => [
      i.startedAt,
      ...i.updates.map((u) => u.createdAt),
    ])
  );
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${esc(pageUrl)}</id>
  <title>${esc(title)}</title>
  <updated>${iso(updated)}</updated>
  <link href="${esc(pageUrl)}"/>
${entries.join("\n")}
</feed>
`;
};
