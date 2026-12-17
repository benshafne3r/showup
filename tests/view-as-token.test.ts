import { describe, expect, it } from "vitest";
import { makeViewAsToken, parseViewAsToken } from "@/server/auth/view-as-token";

const KEY = "test-signing-key";
const target = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";

describe("view as token", () => {
  it("round-trips the target, owner and mode", () => {
    const raw = makeViewAsToken({ targetId: target, ownerId: owner, mode: "edit" }, KEY, 3600);
    expect(parseViewAsToken(raw, KEY)).toMatchObject({ targetId: target, ownerId: owner, mode: "edit" });
  });

  it("rejects a token whose mode was changed from view to edit", () => {
    const raw = makeViewAsToken({ targetId: target, ownerId: owner, mode: "view" }, KEY, 3600);
    expect(parseViewAsToken(raw.replace(".view.", ".edit."), KEY)).toBeNull();
  });

  it("rejects the wrong key, an expired token, the old 4-part format and junk", () => {
    const raw = makeViewAsToken({ targetId: target, ownerId: owner, mode: "edit" }, KEY, 3600);
    expect(parseViewAsToken(raw, "other-key")).toBeNull();
    expect(parseViewAsToken(raw, KEY, Date.now() + 3601_000)).toBeNull();
    expect(parseViewAsToken(`${target}.${owner}.9999999999.sig`, KEY)).toBeNull();
    expect(parseViewAsToken("nonsense", KEY)).toBeNull();
    expect(parseViewAsToken(undefined, KEY)).toBeNull();
    expect(parseViewAsToken(raw, "")).toBeNull();
  });
});
