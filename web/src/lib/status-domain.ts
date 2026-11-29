import type { LocationRewrite } from "@tanstack/react-router";

/** On a status page's own domain, / is the status page instead of the dashboard. */
export const rootIsStatusPage: LocationRewrite = {
  input: ({ url }) => {
    if (url.pathname === "/") {
      url.pathname = "/status";
    }
    return url;
  },
  output: ({ url }) => {
    if (url.pathname === "/status") {
      url.pathname = "/";
    }
    return url;
  },
};
