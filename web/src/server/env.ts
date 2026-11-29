// Server-only configuration. Throws early with a clear message when something is missing.
const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
};

export const secretKey = () => required("WARPPULSE_SECRET_KEY");
export const internalKey = () => required("WARPPULSE_INTERNAL_KEY");
/** Optional: guards the first sign-up on /setup. */
export const setupToken = () => process.env.WARPPULSE_SETUP_TOKEN;
export const authSecret = () => required("WARPPULSE_AUTH_SECRET");
export const engineUrl = () =>
  (
    process.env.WARPPULSE_ENGINE_URL ||
    `http://127.0.0.1:${process.env.WARPPULSE_ENGINE_PORT || 8080}`
  ).replace(/\/$/u, "");
/** Public origin of the engine's /push endpoint, shown to users for heartbeat monitors. */
export const pushBaseUrl = () =>
  (
    process.env.WARPPULSE_PUSH_URL ||
    process.env.WARPPULSE_BASE_URL ||
    ""
  ).replace(/\/$/u, "");
/** Public origin of the dashboard, used in links that leave the box (e-mails, feeds). */
export const appBaseUrl = () =>
  required("WARPPULSE_BASE_URL").replace(/\/$/u, "");
