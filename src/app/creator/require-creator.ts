import "server-only";

import { redirect } from "next/navigation";
import { getSessionUser, type SessionUser } from "@/server/auth/guards";

/**
 * Page-level guard for the creator app: resolves the creator or redirects to
 * the right place instead of throwing. Pages render alongside the layout, so
 * the layout's own redirects don't stop a page from running for a label,
 * manager or admin who opens a /creator link.
 */
export async function requireCreatorPage(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/creator");
  if (user.status !== "active") redirect("/sign-in");
  if (user.role === "label") redirect("/label");
  if (user.role === "manager") redirect("/manager");
  if (user.role === "admin") redirect("/admin");
  return user;
}
