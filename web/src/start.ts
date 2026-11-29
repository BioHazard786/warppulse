import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

import { securityHeaders } from "@/server/security-headers";

// Defining createStart replaces Start's default CSRF protection, so it is listed explicitly.
const csrf = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

const headers = createMiddleware().server(({ next }) => {
  const nonce = Buffer.from(
    crypto.getRandomValues(new Uint8Array(16))
  ).toString("base64");
  const values = securityHeaders(nonce, process.env.NODE_ENV === "production");
  for (const [name, value] of Object.entries(values)) {
    setResponseHeader(name, value);
  }
  return next({ context: { nonce } });
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, headers],
}));
