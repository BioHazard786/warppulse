import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { getGlobalStartContext } from "@tanstack/react-start";

import { getContext } from "./integrations/tanstack-query/root-provider";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const context = getContext();

  // Server: the per-request CSP nonce from src/start.ts. Client: undefined.
  const nonce = (getGlobalStartContext() as { nonce?: string } | undefined)
    ?.nonce;
  const router = createTanStackRouter({
    routeTree,
    context,
    ssr: { nonce },
    scrollRestoration: true,
    // The app shell scrolls inside its panel, not the window.
    scrollToTopSelectors: ["#app-scroll"],
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });

  setupRouterSsrQueryIntegration({ router, queryClient: context.queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
