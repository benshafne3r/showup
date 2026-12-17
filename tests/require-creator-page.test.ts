import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSessionUser } = vi.hoisted(() => ({ getSessionUser: vi.fn() }));
vi.mock("@/server/auth/guards", () => ({ getSessionUser }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { requireCreatorPage } from "@/app/creator/require-creator";

const user = (role: string, status = "active") => ({ id: "u1", email: "a@b.test", fullName: "A", role, status });

/**
 * A label, manager or admin opening a /creator link used to crash the page
 * with "Creator account required" (Sentry JAVASCRIPT-NEXTJS-C). Creator pages
 * must send them to their own home instead of throwing.
 */
describe("requireCreatorPage", () => {
  beforeEach(() => getSessionUser.mockReset());

  it("returns a signed-in creator", async () => {
    getSessionUser.mockResolvedValue(user("creator"));
    await expect(requireCreatorPage()).resolves.toMatchObject({ role: "creator" });
  });

  it.each([
    ["label", "/label"],
    ["manager", "/manager"],
    ["admin", "/admin"],
  ])("sends a %s to %s", async (role, home) => {
    getSessionUser.mockResolvedValue(user(role));
    await expect(requireCreatorPage()).rejects.toThrow(`REDIRECT ${home}`);
  });

  it("sends a signed-out visitor to sign in", async () => {
    getSessionUser.mockResolvedValue(null);
    await expect(requireCreatorPage()).rejects.toThrow("REDIRECT /sign-in?next=/creator");
  });

  it("sends a suspended creator to sign in", async () => {
    getSessionUser.mockResolvedValue(user("creator", "suspended"));
    await expect(requireCreatorPage()).rejects.toThrow("REDIRECT /sign-in");
  });
});
