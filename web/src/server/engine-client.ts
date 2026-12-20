import type { HostSnapshot } from "@/lib/usage";

import { engineUrl, internalKey } from "./env";

const headers = () => ({ Authorization: `Bearer ${internalKey()}` });

export interface RunResult {
  degraded: boolean;
  latencyMs: number;
  message: string;
  ok: boolean;
}

/** Asks the engine to check a monitor right now ("Test now"). */
export const runMonitorNow = async (monitorId: string): Promise<RunResult> => {
  const res = await fetch(
    `${engineUrl()}/internal/run/${encodeURIComponent(monitorId)}`,
    {
      headers: headers(),
      method: "POST",
      signal: AbortSignal.timeout(70_000),
    }
  );
  const body = (await res.json()) as RunResult & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Engine returned HTTP ${res.status}`);
  }
  return body;
};

/** Asks a connected agent how busy its host is right now (already authorised by the caller). */
export const agentSnapshot = async (agentId: string): Promise<HostSnapshot> => {
  const res = await fetch(
    `${engineUrl()}/internal/agents/${encodeURIComponent(agentId)}/snapshot`,
    { headers: headers(), signal: AbortSignal.timeout(10_000) }
  );
  const body = (await res.json()) as HostSnapshot & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Engine returned HTTP ${res.status}`);
  }
  return body;
};

/** Opens the engine's live event stream for one organization (already authorised by the caller). */
export const openEventStream = (orgId: string, signal: AbortSignal) =>
  fetch(`${engineUrl()}/internal/events?org=${encodeURIComponent(orgId)}`, {
    headers: headers(),
    signal,
  });
