import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureRequestError = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureRequestError, init: vi.fn() }));

import { onRequestError } from "../src/instrumentation";

type Args = Parameters<typeof onRequestError>;

function report(message: string, routePath: string) {
  const request = { path: "/x", method: "POST", headers: {} } as Args[1];
  const context = { routerKind: "App Router", routePath, routeType: "render" } as Args[2];
  return onRequestError(new Error(message), request, context);
}

const STALE = "Failed to find Server Action. This request might be from an older or newer deployment.";

describe("onRequestError", () => {
  beforeEach(() => {
    vi.stubEnv("SENTRY_DSN", "https://key@example.invalid/1");
    captureRequestError.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("skips bot server-action posts to marketing pages", async () => {
    await report(STALE, "/(marketing)/page");
    expect(captureRequestError).not.toHaveBeenCalled();
  });

  it("skips bot server-action posts to URLs that don't exist", async () => {
    await report(STALE, "/_not-found/page");
    expect(captureRequestError).not.toHaveBeenCalled();
  });

  it("still reports a stale server action on an app page", async () => {
    await report(STALE, "/(app)/label/shows/page");
    expect(captureRequestError).toHaveBeenCalledTimes(1);
  });

  it("still reports other errors on a not-found page", async () => {
    await report("boom", "/_not-found/page");
    expect(captureRequestError).toHaveBeenCalledTimes(1);
  });
});
