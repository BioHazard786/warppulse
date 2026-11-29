import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import {
  getRequestHost,
  setResponseHeader,
} from "@tanstack/react-start/server";

import { db } from "@/db/index";
import { appBaseUrl } from "@/server/env";
import { securityHeaders } from "@/server/security-headers";
import { showsStatusAtRoot } from "@/server/status-domain";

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

const statusDomain = createMiddleware().server(
  async ({ handlerType, next, pathname }) =>
    next({
      context: {
        statusAtRoot:
          handlerType === "router" &&
          (await showsStatusAtRoot(db, {
            baseUrl: appBaseUrl(),
            host: getRequestHost({ xForwardedHost: true }),
            pathname,
          })),
      },
    })
);

export const startInstance = createStart(() => ({
  requestMiddleware: [csrf, headers, statusDomain],
}));
