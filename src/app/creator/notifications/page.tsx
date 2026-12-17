import type { Metadata } from "next";
import { requireCreatorPage } from "@/app/creator/require-creator";
import { NotificationsPage } from "@/components/notifications-page";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function CreatorNotificationsPage() {
  const user = await requireCreatorPage();
  return <NotificationsPage userId={user.id} />;
}
