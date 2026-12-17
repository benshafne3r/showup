import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The signed "view as" cookie value, shared by the proxy and the server (so
 * no "server-only" / next/headers imports here).
 *
 *   targetId.ownerId.expSeconds.mode.signature
 *
 * mode "view" is read-only. mode "edit" (label accounts only) lets the owner
 * make changes on the label's behalf, except anything that moves money.
 */
export type ViewAsMode = "view" | "edit";
export type ViewAsToken = { targetId: string; ownerId: string; exp: number; mode: ViewAsMode };

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(`view-as:${payload}`).digest("base64url");
}

export function makeViewAsToken(
  t: { targetId: string; ownerId: string; mode: ViewAsMode },
  key: string,
  ttlSeconds: number,
  now = Date.now(),
): string {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const payload = `${t.targetId}.${t.ownerId}.${exp}.${t.mode}`;
  return `${payload}.${sign(payload, key)}`;
}

/** The token if the signature is right and it hasn't expired; otherwise null. */
export function parseViewAsToken(raw: string | undefined, key: string, now = Date.now()): ViewAsToken | null {
  if (!raw || !key) return null;
  const parts = raw.split(".");
  if (parts.length !== 5) return null;
  const [targetId, ownerId, exp, mode, sig] = parts;
  if (!targetId || !ownerId || !exp || !sig || (mode !== "view" && mode !== "edit")) return null;
  const expected = Buffer.from(sign(`${targetId}.${ownerId}.${exp}.${mode}`, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!(Number(exp) * 1000 > now)) return null;
  return { targetId, ownerId, exp: Number(exp), mode };
}
