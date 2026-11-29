import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { rootIsStatusPage } from "./status-domain";

const routerAt = (path: string, rewrite?: typeof rootIsStatusPage) => {
  const root = createRootRoute();
  const routeTree = root.addChildren(
    ["/", "/about", "/status", "/status/$slug"].map((p) =>
      createRoute({ getParentRoute: () => root, path: p })
    )
  );
  return createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    origin: "https://status.client.com",
    rewrite,
    routeTree,
  });
};

describe("status page at /", () => {
  it("serves the status route at / without a redirect", () => {
    const router = routerAt("/?subscribed=1", rootIsStatusPage);
    expect(router.latestLocation.pathname).toBe("/status");
    // The router redirects when these differ, so equality is what keeps / clean.
    const canonical = router.buildLocation({ search: true, to: "/status" });
    expect(canonical.publicHref).toBe("/?subscribed=1");
    expect(router.latestLocation.publicHref).toBe("/?subscribed=1");
  });

  it("leaves every other path alone", () => {
    for (const path of ["/about", "/status/acme"]) {
      const router = routerAt(path, rootIsStatusPage);
      expect(router.latestLocation.pathname).toBe(path);
      expect(router.buildLocation({ to: path }).publicHref).toBe(path);
    }
  });

  it("can be switched on after creation, as hydration does", () => {
    const router = routerAt("/");
    expect(router.state.location.pathname).toBe("/");
    router.update({ ...router.options, rewrite: rootIsStatusPage });
    expect(router.state.location.pathname).toBe("/status");
  });
});
