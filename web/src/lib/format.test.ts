import { describe, expect, it } from "vitest";

import {
  dayState,
  formatDuration,
  formatLatency,
  formatUptime,
  headersToText,
  parseHeaders,
  parseTags,
  relativeTime,
  incidentMeta,
  slugify,
  statusMeta,
  summarize,
  toChartRows,
} from "./format";

describe("formatting", () => {
  it("formats uptime and latency, with a dash for no data", () => {
    expect(formatUptime(99.9549)).toBe("99.95%");
    expect(formatUptime(100)).toBe("100%");
    expect(formatUptime(null)).toBe("—");
    expect(formatLatency(123.4)).toBe("123 ms");
    expect(formatLatency(1530)).toBe("1.53 s");
    expect(formatLatency(null)).toBe("—");
  });

  it("describes time relative to now", () => {
    const now = 1_000_000_000;
    expect(relativeTime(now - 5000, now)).toBe("just now");
    expect(relativeTime(now - 3 * 60_000, now)).toBe("3m ago");
    expect(relativeTime(now - 5 * 3_600_000, now)).toBe("5h ago");
    expect(relativeTime(now - 2 * 86_400_000, now)).toBe("2d ago");
    expect(relativeTime(null, now)).toBe("never");
  });

  it("maps every status to a label and tone, including unknown ones", () => {
    expect(statusMeta("up")).toMatchObject({ label: "Up", tone: "up" });
    expect(statusMeta("down")).toMatchObject({ label: "Down", tone: "down" });
    expect(statusMeta("paused").label).toBe("Paused");
    expect(statusMeta("weird").tone).toBe("pending");
  });
});

describe("form helpers", () => {
  it("parses comma separated tags, dropping blanks and duplicates", () => {
    expect(parseTags(" prod, api ,,prod ")).toEqual(["prod", "api"]);
    expect(parseTags("")).toEqual([]);
  });

  it("round-trips headers through the 'Name: value' text format", () => {
    const text = "Authorization: Bearer a:b\nX-Env:  prod";
    const parsed = parseHeaders(text);
    expect(parsed).toEqual({
      headers: { Authorization: "Bearer a:b", "X-Env": "prod" },
    });
    expect(headersToText(parsed.headers ?? {})).toBe(
      "Authorization: Bearer a:b\nX-Env: prod"
    );
    expect(parseHeaders("")).toEqual({ headers: {} });
    expect(parseHeaders("no colon here").error).toMatch(/line 1/);
  });
});

describe(toChartRows, () => {
  it("turns series points into chart rows with readable labels", () => {
    const ts = Date.UTC(2026, 2, 10, 14, 15);
    const rows = toChartRows(
      [{ p50: 80, p95: 140, total: 4, ts, up: 3, uptime: 75 }],
      "24h"
    );
    expect(rows).toEqual([
      {
        failed: 1,
        label: expect.stringMatching(/\d/),
        p50: 80,
        p95: 140,
        ts,
        uptime: 75,
      },
    ]);
    const daily = toChartRows(
      [{ p50: null, p95: null, total: 0, ts, up: 0, uptime: null }],
      "90d"
    );
    expect(daily[0]).toMatchObject({ failed: 0, p50: null, uptime: null });
  });
});

describe(summarize, () => {
  const point = (
    p50: number | null,
    p95: number | null,
    total: number,
    up: number
  ) => ({
    p50,
    p95,
    total,
    ts: 0,
    up,
    uptime: total ? (up / total) * 100 : null,
  });

  it("weights uptime by checks and skips buckets without data", () => {
    const points = [
      point(100, 200, 10, 10),
      point(null, null, 0, 0),
      point(300, 900, 30, 28),
    ];
    expect(summarize(points)).toStrictEqual({
      failed: 2,
      median: 300,
      total: 40,
      uptime: 95,
      worst: 900,
    });
  });

  it("has no numbers when nothing was checked", () => {
    expect(summarize([])).toStrictEqual({
      failed: 0,
      median: null,
      total: 0,
      uptime: null,
      worst: null,
    });
  });
});

describe(incidentMeta, () => {
  it("maps incident states to status tones, unknown ones to open", () => {
    expect(incidentMeta("acknowledged").tone).toBe("degraded");
    expect(incidentMeta("resolved").tone).toBe("up");
    expect(incidentMeta("weird").tone).toBe("down");
  });
});

describe(slugify, () => {
  it("makes URL-safe slugs and falls back when nothing is left", () => {
    expect(slugify("Acme Inc. — Prod!")).toBe("acme-inc-prod");
    expect(slugify("  ")).toBe("workspace");
  });
});

describe(dayState, () => {
  it("grades a day by its uptime", () => {
    expect(dayState({ uptime: null })).toBe("nodata");
    expect(dayState({ uptime: 100 })).toBe("operational");
    expect(dayState({ uptime: 99.5 })).toBe("degraded");
    expect(dayState({ uptime: 80 })).toBe("outage");
  });

  it("calls it maintenance only when the window explains the downtime", () => {
    expect(dayState({ maintenance: 10, uptime: 91 })).toBe("maintenance");
    expect(dayState({ maintenance: 10, uptime: null })).toBe("maintenance");
    expect(dayState({ maintenance: 1, uptime: 50 })).toBe("outage");
  });
});

describe(formatDuration, () => {
  it("keeps the two largest units", () => {
    expect(formatDuration(30_000)).toBe("1m");
    expect(formatDuration(45 * 60_000)).toBe("45m");
    expect(formatDuration(3 * 3_600_000)).toBe("3h");
    expect(formatDuration(90 * 60_000)).toBe("1h 30m");
    expect(formatDuration(50 * 3_600_000)).toBe("2d 2h");
  });
});

describe("relativeTime in the future", () => {
  it("counts down to upcoming moments", () => {
    expect(relativeTime(1000 + 3 * 86_400_000, 1000)).toBe("in 3d");
    expect(relativeTime(1000 + 5 * 60_000, 1000)).toBe("in 5m");
  });
});
