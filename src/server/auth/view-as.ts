import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { serverEnv } from "@/lib/env";
import { sessionClient } from "@/server/db/server-client";
import { isPlatformOwner } from "./owner-emails";
import { makeViewAsToken, parseViewAsToken, type ViewAsMode } from "./view-as-token";

/**
 * Owner-only "view as": the owner sees the app as another user. A signed,
 * httpOnly cookie names the target; it only takes effect when the real
 * signed-in user is a platform owner, and expires after an hour.
 *
 * Read-only ("view") for creators and managers: the proxy refuses every server
 * action. For a label ("edit") the owner can make changes on the label's
 * behalf, except anything that moves money (see refuseMoneyWhileViewing).
 */
export const VIEW_AS_COOKIE = "showup_view_as";
/** Readable by the browser; carries no identity: "1" read-only, "edit" for a label. */
export const VIEWING_FLAG_COOKIE = "showup_viewing";
const TTL_SECONDS = 60 * 60;

/** View as a label can change things; everyone else is read-only. */
export function viewAsModeFor(role: string): ViewAsMode {
  return role === "label" ? "edit" : "view";
}

export function viewAsCookieValue(targetId: string, ownerId: string, mode: ViewAsMode): { value: string; maxAge: number } {
  return {
    value: makeViewAsToken({ targetId, ownerId, mode }, serverEnv.supabaseServiceRoleKey, TTL_SECONDS),
    maxAge: TTL_SECONDS,
  };
}

/** The real (cookie-session) auth user, ignoring any "view as". */
export const realAuthUser = cache(async () => {
  const db = await sessionClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return user;
});

/** The active "view as" target, verified; null when not viewing as anyone. */
export const readViewAs = cache(async (): Promise<{ targetId: string; ownerId: string; mode: ViewAsMode } | null> => {
  const token = parseViewAsToken((await cookies()).get(VIEW_AS_COOKIE)?.value, serverEnv.supabaseServiceRoleKey);
  if (!token) return null;

  const real = await realAuthUser();
  if (!real || real.id !== token.ownerId || !isPlatformOwner(real.email)) return null;
  return { targetId: token.targetId, ownerId: token.ownerId, mode: token.mode };
});
