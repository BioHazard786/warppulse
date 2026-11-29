import type { MonitorType } from "@/db/schema";

import { fieldErrors } from "./form-errors";
import type { FormErrors } from "./form-errors";
import { headersToText, parseHeaders, parseTags } from "./format";
import { monitorInput } from "./monitor-schema";
import type { MonitorInput } from "./monitor-schema";

/** Flat, string-friendly form state; converted to a MonitorInput on submit. */
export interface MonitorFormState {
  acceptStatus: string;
  agentIds: string[];
  body: string;
  channelIds: string[];
  container: string;
  domain: string;
  enabled: boolean;
  expected: string;
  followRedirects: boolean;
  headersText: string;
  host: string;
  ignoreTls: boolean;
  intervalSeconds: number;
  jsonExpected: string;
  jsonPath: string;
  keyword: string;
  keywordInvert: boolean;
  latencyAnomaly: boolean;
  maxLatencyMs: number;
  method: string;
  name: string;
  port: number;
  recordType: string;
  remindMinutes: number;
  resolver: string;
  retries: number;
  /** undefined = keep whatever secret headers are stored. */
  secretHeadersText: string | undefined;
  service: string;
  tagsText: string;
  tlsMode: "none" | "starttls" | "tls";
  timeoutSeconds: number;
  type: MonitorType;
  url: string;
  useTls: boolean;
  warnDays: number;
}

export const emptyForm = (): MonitorFormState => ({
  acceptStatus: "200-299",
  agentIds: [],
  body: "",
  channelIds: [],
  container: "",
  domain: "",
  enabled: true,
  expected: "",
  followRedirects: true,
  headersText: "",
  host: "",
  ignoreTls: false,
  intervalSeconds: 60,
  jsonExpected: "",
  jsonPath: "",
  keyword: "",
  keywordInvert: false,
  latencyAnomaly: false,
  maxLatencyMs: 0,
  method: "GET",
  name: "",
  port: 443,
  recordType: "A",
  remindMinutes: 0,
  resolver: "",
  retries: 2,
  secretHeadersText: "",
  service: "",
  tagsText: "",
  tlsMode: "starttls",
  timeoutSeconds: 10,
  type: "http",
  url: "",
  useTls: true,
  warnDays: 14,
});

const configFor = (f: MonitorFormState, headers: Record<string, string>) => {
  switch (f.type) {
    case "http": {
      return {
        acceptStatus: f.acceptStatus,
        body: f.body,
        followRedirects: f.followRedirects,
        headers,
        ignoreTls: f.ignoreTls,
        jsonExpected: f.jsonExpected,
        jsonPath: f.jsonPath,
        keyword: f.keyword,
        keywordInvert: f.keywordInvert,
        maxLatencyMs: f.maxLatencyMs,
        method: f.method,
        url: f.url,
      };
    }
    case "tcp": {
      return { host: f.host, port: f.port };
    }
    case "ping": {
      return { host: f.host };
    }
    case "dns": {
      return {
        expected: f.expected,
        host: f.host,
        recordType: f.recordType,
        resolver: f.resolver,
      };
    }
    case "tls": {
      return { host: f.host, port: f.port, warnDays: f.warnDays };
    }
    case "domain": {
      return { domain: f.domain, warnDays: f.warnDays };
    }
    case "smtp":
    case "imap": {
      return { host: f.host, port: f.port, tls: f.tlsMode };
    }
    case "postgres":
    case "mysql":
    case "redis": {
      return { host: f.host, port: f.port };
    }
    case "grpc": {
      return { host: f.host, port: f.port, service: f.service, tls: f.useTls };
    }
    case "websocket": {
      return { url: f.url };
    }
    default: {
      return {};
    }
  }
};

export const toMonitorInput = (
  f: MonitorFormState
): {
  error?: string;
  field?: "headersText" | "secretHeadersText";
  input?: MonitorInput;
} => {
  const headers = parseHeaders(f.headersText);
  if (headers.error) {
    return { error: headers.error, field: "headersText" };
  }
  const input = {
    agentIds: f.agentIds,
    channelIds: f.channelIds,
    config: configFor(f, headers.headers ?? {}),
    container: f.container,
    enabled: f.enabled,
    intervalSeconds: f.intervalSeconds,
    latencyAnomaly: f.latencyAnomaly,
    name: f.name,
    remindMinutes: f.remindMinutes,
    retries: f.retries,
    tags: parseTags(f.tagsText),
    timeoutSeconds: f.timeoutSeconds,
    type: f.type,
  } as MonitorInput;
  if (f.type === "http" && f.secretHeadersText !== undefined) {
    const secret = parseHeaders(f.secretHeadersText);
    if (secret.error) {
      return { error: secret.error, field: "secretHeadersText" };
    }
    return {
      input: { ...input, secretHeaders: secret.headers } as MonitorInput,
    };
  }
  return { input };
};

// Where the form calls a field something else than the schema does.
const RENAMED: Record<string, keyof MonitorFormState> = {
  headers: "headersText",
  secretHeaders: "secretHeadersText",
  tags: "tagsText",
  tls: "tlsMode",
};

export const monitorErrors = (f: MonitorFormState): FormErrors | undefined => {
  const { error, field, input } = toMonitorInput(f);
  if (error && field) {
    return { fields: { [field]: error } };
  }
  return fieldErrors(monitorInput.safeParse(input), (path) => {
    const key = String(path[0] === "config" ? path[1] : path[0]);
    return RENAMED[key] ?? key;
  });
};

interface ExistingMonitor {
  agentIds: string[];
  channelIds: string[];
  config: Record<string, unknown>;
  container: string;
  enabled: boolean;
  intervalSeconds: number;
  latencyAnomaly: boolean;
  name: string;
  remindMinutes: number;
  retries: number;
  tags: string[];
  timeoutSeconds: number;
  type: MonitorType;
}

export const formFromMonitor = (m: ExistingMonitor): MonitorFormState => {
  const c = m.config as Partial<
    Record<string, string | number | boolean | Record<string, string>>
  >;
  const base = emptyForm();
  const pick = <K extends keyof MonitorFormState>(key: K) =>
    (c[key] ?? base[key]) as MonitorFormState[K];
  return {
    ...base,
    acceptStatus: pick("acceptStatus"),
    agentIds: m.agentIds,
    body: pick("body"),
    channelIds: m.channelIds,
    container: m.container,
    domain: pick("domain"),
    enabled: m.enabled,
    expected: pick("expected"),
    followRedirects: pick("followRedirects"),
    headersText: headersToText(
      (c.headers as Record<string, string> | undefined) ?? {}
    ),
    host: pick("host"),
    ignoreTls: pick("ignoreTls"),
    service: pick("service"),
    // `tls` is a mode for smtp/imap and an on/off switch for grpc.
    tlsMode:
      typeof c.tls === "string"
        ? (c.tls as MonitorFormState["tlsMode"])
        : base.tlsMode,
    useTls: typeof c.tls === "boolean" ? c.tls : base.useTls,
    intervalSeconds: m.intervalSeconds,
    jsonExpected: pick("jsonExpected"),
    jsonPath: pick("jsonPath"),
    keyword: pick("keyword"),
    keywordInvert: pick("keywordInvert"),
    latencyAnomaly: m.latencyAnomaly,
    maxLatencyMs: pick("maxLatencyMs"),
    method: pick("method"),
    name: m.name,
    port: pick("port"),
    recordType: pick("recordType"),
    remindMinutes: m.remindMinutes,
    resolver: pick("resolver"),
    retries: m.retries,
    secretHeadersText: undefined,
    tagsText: m.tags.join(", "),
    timeoutSeconds: m.timeoutSeconds,
    type: m.type,
    url: pick("url"),
    warnDays: pick("warnDays"),
  };
};
