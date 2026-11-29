const COLORS: Record<string, string> = {
  degraded: "#f59e0b",
  maintenance: "#0ea5e9",
  operational: "#22c55e",
  outage: "#ef4444",
};

const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// Rough width for the 11px Verdana used by shields-style badges.
const textWidth = (s: string) => s.length * 6.5 + 12;

export const badgeSvg = (label: string, message: string) => {
  const l = escape(label);
  const m = escape(message);
  const lw = textWidth(label);
  const mw = textWidth(message);
  const color = COLORS[message] ?? "#9ca3af";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + mw}" height="20" role="img" aria-label="${l}: ${m}"><title>${l}: ${m}</title><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${mw}" height="20" fill="${color}"/><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,sans-serif" font-size="11"><text x="${lw / 2}" y="14">${l}</text><text x="${lw + mw / 2}" y="14">${m}</text></g></svg>`;
};
