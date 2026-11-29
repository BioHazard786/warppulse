import { afterEach, describe, expect, it, vi } from "vitest";

import { appBaseUrl, engineUrl, pushBaseUrl } from "./env";

describe("env", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("finds the engine on WARPPULSE_ENGINE_PORT unless a URL is given", () => {
    vi.stubEnv("WARPPULSE_ENGINE_URL", "");
    vi.stubEnv("WARPPULSE_ENGINE_PORT", "");
    expect(engineUrl()).toBe("http://127.0.0.1:8080");
    vi.stubEnv("WARPPULSE_ENGINE_PORT", "9100");
    expect(engineUrl()).toBe("http://127.0.0.1:9100");
    vi.stubEnv("WARPPULSE_ENGINE_URL", "http://engine:8080/");
    expect(engineUrl()).toBe("http://engine:8080");
  });

  it("uses WARPPULSE_BASE_URL for links, and for /push when no push URL is set", () => {
    vi.stubEnv("WARPPULSE_BASE_URL", "https://pulse.example/");
    vi.stubEnv("WARPPULSE_PUSH_URL", "");
    expect(appBaseUrl()).toBe("https://pulse.example");
    expect(pushBaseUrl()).toBe("https://pulse.example");
    vi.stubEnv("WARPPULSE_PUSH_URL", "http://localhost:8080/");
    expect(pushBaseUrl()).toBe("http://localhost:8080");
  });
});
