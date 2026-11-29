import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { getGlobalStartContext } from "@tanstack/react-start";

import { getContext } from "./integrations/tanstack-query/root-provider";
import { rootIsStatusPage } from "./lib/status-domain";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const context = getContext();

  // Server: the per-request values from src/start.ts. Client: undefined.
  const start = getGlobalStartContext() as
    | { nonce?: string; statusAtRoot?: boolean }
    | undefined;
  const statusAtRoot = start?.statusAtRoot ?? false;
  const router = createTanStackRouter({
    routeTree,
    context,
    ssr: { nonce: start?.nonce },
    rewrite: statusAtRoot ? rootIsStatusPage : undefined,
    // The browser cannot tell a status domain by itself; hydrate runs before it matches the URL.
    dehydrate: () => ({ statusAtRoot }),
    hydrate: (data) => {
      if (data.statusAtRoot) {
        router.update({ ...router.options, rewrite: rootIsStatusPage });
      }
    },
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
