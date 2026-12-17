import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { requireCreatorPage } from "@/app/creator/require-creator";
import { getThreadForViewer } from "@/server/services/messaging-queries";
import { markThreadRead } from "@/server/services/messaging";
import { agencyForCreator } from "@/server/services/agencies";
import { ThreadView } from "@/components/messaging/thread-view";
import { ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CreatorThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ threadId: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const user = await requireCreatorPage();
  const { threadId } = await params;
  const { before } = await searchParams;
  // Represented creators' label threads belong to their management company.
  if (await agencyForCreator(user.id)) redirect("/creator/messages?tab=messages");
  const thread = await getThreadForViewer(threadId, { id: user.id, side: "creator" }, { before });
  if (!thread) notFound();
  // Viewing as this user (owner tool) must not mark their messages read.
  if (!user.viewedBy) await markThreadRead(user.id, threadId);

  return (
    <div className="space-y-4">
      <Link
        href="/creator/messages"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> All messages
      </Link>
      <ThreadView
        threadId={threadId}
        subject={thread.subject}
        counterpartName={thread.counterpartName}
        messages={thread.messages}
        olderHref={thread.olderCursor ? `/creator/messages/${threadId}?before=${encodeURIComponent(thread.olderCursor)}` : null}
        latestHref={before ? `/creator/messages/${threadId}` : null}
      />
    </div>
  );
}
