import type { Db } from "@/db/client";

import { isKnownDomain } from "./domain/status-pages";

export const showsStatusAtRoot = async (
  db: Db,
  {
    baseUrl,
    host,
    pathname,
  }: { baseUrl: string; host: string; pathname: string }
) => {
  const [domain] = host.toLowerCase().split(":");
  // Caddyfiles from before v1.2.0 redirect / to /status; sending that back to / would loop.
  const redirected = pathname.replace(/\/$/u, "") === "/status";
  const dashboard = domain === new URL(baseUrl).hostname;
  return !redirected && !dashboard && (await isKnownDomain(db, domain));
};
