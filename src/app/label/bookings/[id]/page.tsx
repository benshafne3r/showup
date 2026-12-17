import { notFound } from "next/navigation";
import Link from "next/link";
import { requireLabelPage } from "../../require-label";
import { serviceDb } from "@/server/db/service";
import { signedFileUrls } from "@/server/services/uploads";
import { StatusBadge } from "@/components/status-badge";
import {
  ATTENDANCE_STATUS_META,
  AUTHORIZATION_STATUS_META,
  BOOKING_STATUS_META,
  CONTENT_STATUS_META,
  CONTENT_VERIFICATION_META,
  CREATOR_PAYMENT_STATUS_META,
} from "@/lib/statuses";
import { formatShowDateLong, formatDateTime, isShowDay, showIsOver } from "@/lib/dates";
import { hoursLeft } from "@/lib/holds";
import { MarkAttendedButton } from "../../mark-attended-button";
import { formatCents } from "@/lib/money";
import { companyDefaultPaymentMethod } from "@/server/services/payments";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TermsBreakdown } from "@/components/terms-breakdown";
import { InstructionsForm } from "./instructions-form";
import { AttendanceReview } from "./attendance-review";
import { ContentReview } from "./content-review";
import { NoShowActions } from "./no-show-actions";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { RetryPayoutButton } from "./retry-payout";
import { ExternalLink, MapPin, MessageSquare } from "lucide-react";
import { formatDistance } from "@/lib/geo";

export const dynamic = "force-dynamic";

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact" });

export default async function LabelBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requireLabelPage();
  const { id } = await params;
  const db = serviceDb();

  const { data: booking } = await db
    .from("bookings")
    .select(
      `id, status, request_id, creator_id, stated_ticket_value_cents, deposit_percentage,
       authorization_amount_cents, creator_payment_cents, ticket_count, includes_plus_one,
       content_required, content_state, content_deadline_at, attendance_state,
       acceptance_deadline_at, accepted_at, ticket_instructions, ticket_instructions_sent_at,
       canceled_at, cancel_reason, completed_at, created_at,
       shows!inner(date, artists(name), venues(name, city)),
       users:users!creator_id(full_name),
       authorization_records(id, status, amount_cents, scheduled_for, authorized_at, released_at, captured_at, capture_amount_cents, failure_reason, expires_at, created_at),
       creator_payment_records(status, amount_cents, paid_at, failure_reason, funding_status, funding_amount_cents, funding_failure, funded_at, refunded_at),
       attendance_submissions(id, status, method, distance_m, checked_in_at, note, proof_paths, review_note, created_at),
       content_submissions(id, status, post_url, caption_note, proof_paths, review_note, submitted_at, platform, verification_status, view_count, like_count, last_checked_at)`,
    )
    .eq("id", id)
    .eq("company_id", context.companyId)
    .maybeSingle();
  if (!booking) notFound();

  const { data: thread } = await db
    .from("message_threads")
    .select("id")
    .eq("request_id", booking.request_id)
    .maybeSingle();

  const creatorName = booking.users?.full_name ?? "Creator";
  const canMarkAttended =
    ["confirmed", "authorization_failed", "no_show_review"].includes(booking.status) &&
    booking.attendance_state !== "approved" &&
    isShowDay(booking.shows.date);
  const activeAuth = [...(booking.authorization_records ?? [])].sort((a, b) =>
    a.created_at < b.created_at ? 1 : -1,
  )[0];
  const paymentRecord = booking.creator_payment_records;
  // The label pays the content fee when approving; show which card that hits.
  const payCard =
    booking.creator_payment_cents > 0 && !["charged", "waived"].includes(paymentRecord?.funding_status ?? "")
      ? await companyDefaultPaymentMethod(context.companyId)
      : null;

  const latestAttendance = [...(booking.attendance_submissions ?? [])].sort((a, b) =>
    a.created_at < b.created_at ? 1 : -1,
  )[0];
  const attendanceProofUrls = latestAttendance
    ? await signedFileUrls("proofs", latestAttendance.proof_paths)
    : [];

  const contentSubmissions = await Promise.all(
    [...(booking.content_submissions ?? [])]
      .sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1))
      .map(async (submission) => ({
        ...submission,
        proofUrls: await signedFileUrls("proofs", submission.proof_paths),
      })),
  );

  const canSendInstructions = ["confirmed", "authorization_failed", "attended"].includes(booking.status);
  const canReviewAttendance =
    latestAttendance?.status === "submitted" &&
    ["confirmed", "attended", "authorization_failed", "no_show_review"].includes(booking.status);
  const showNoShowActions =
    ["confirmed", "no_show_review"].includes(booking.status) &&
    booking.attendance_state !== "approved" &&
    showIsOver(booking.shows.date);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            <Link href="/label/tours" className="hover:underline">Shows</Link> / booking
          </p>
          <h1 className="text-2xl font-bold tracking-tight">
            {creatorName} @ {booking.shows.artists?.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {formatShowDateLong(booking.shows.date)} · {booking.shows.venues?.name},{" "}
            {booking.shows.venues?.city} · {booking.ticket_count} ticket
            {booking.ticket_count > 1 ? "s" : ""}
            {booking.includes_plus_one ? " (+1)" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge {...BOOKING_STATUS_META[booking.status]} />
          {thread ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/label/messages/${thread.id}`}>
                <MessageSquare className="size-4" aria-hidden /> Message
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {/* Ticket instructions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ticket instructions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {booking.ticket_instructions ? (
                <div className="rounded-lg border bg-muted/40 p-3 whitespace-pre-wrap">
                  {booking.ticket_instructions}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Sent {booking.ticket_instructions_sent_at ? formatDateTime(booking.ticket_instructions_sent_at) : ""}
                  </p>
                </div>
              ) : null}
              {canSendInstructions ? (
                <InstructionsForm
                  bookingId={booking.id}
                  existing={booking.ticket_instructions ?? ""}
                />
              ) : !booking.ticket_instructions ? (
                <p className="text-muted-foreground">
                  Instructions can be sent once the booking is confirmed.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Attendance review */}
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Attendance</CardTitle>
              <StatusBadge {...ATTENDANCE_STATUS_META[booking.attendance_state]} />
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {latestAttendance ? (
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p>
                    Checked in {formatDateTime(latestAttendance.checked_in_at)}
                    {latestAttendance.method === "photo" && latestAttendance.note ? `: “${latestAttendance.note}”` : ""}
                  </p>
                  {latestAttendance.method === "label" ? (
                    <p className="mt-1 text-emerald-300">Marked attended by your team. Hold released.</p>
                  ) : latestAttendance.method === "location" ? (
                    <p className="mt-1 flex items-center gap-1.5 text-emerald-300">
                      <MapPin className="size-3.5" aria-hidden />
                      Verified by location
                      {latestAttendance.distance_m != null ? `, ${formatDistance(latestAttendance.distance_m)} from the venue` : ""}.
                      Hold released automatically.
                    </p>
                  ) : attendanceProofUrls.length ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {attendanceProofUrls.map((proof, index) =>
                        proof.url ? (
                          <a key={index} href={proof.url} target="_blank" rel="noreferrer">
                            <img
                              src={proof.url}
                              alt={`Attendance proof ${index + 1} from ${creatorName}`}
                              className="h-28 w-auto rounded-md border object-cover"
                            />
                          </a>
                        ) : null,
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">No proof images attached.</p>
                  )}
                  {latestAttendance.review_note ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Review note: {latestAttendance.review_note}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-muted-foreground">The creator hasn&apos;t checked in yet.</p>
                  {canMarkAttended ? (
                    <MarkAttendedButton bookingId={booking.id} creatorName={creatorName} />
                  ) : null}
                </div>
              )}
              {canReviewAttendance ? <AttendanceReview bookingId={booking.id} /> : null}
              {showNoShowActions && !canReviewAttendance ? (
                <NoShowActions
                  bookingId={booking.id}
                  holdActive={activeAuth?.status === "authorized"}
                  holdExpired={activeAuth?.status === "expired"}
                  hoursToDecide={
                    activeAuth?.status === "authorized" && activeAuth.expires_at ? hoursLeft(activeAuth.expires_at) : null
                  }
                  holdCents={booking.authorization_amount_cents}
                />
              ) : null}
            </CardContent>
          </Card>

          {/* Content review */}
          {booking.content_required ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">Content review</CardTitle>
                <StatusBadge {...CONTENT_STATUS_META[booking.content_state]} />
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {booking.content_deadline_at ? (
                  <p className="text-xs text-muted-foreground">
                    Creator deadline: {formatDateTime(booking.content_deadline_at)}
                  </p>
                ) : null}
                {contentSubmissions.length === 0 ? (
                  <p className="text-muted-foreground">No content submitted yet.</p>
                ) : (
                  contentSubmissions.map((submission) => (
                    <div key={submission.id} className="space-y-2 rounded-lg border bg-muted/40 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={submission.post_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-w-0 items-center gap-1 truncate text-primary hover:underline"
                        >
                          {submission.post_url} <ExternalLink className="size-3 shrink-0" aria-hidden />
                        </a>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {submission.verification_status !== "unchecked" ? (
                            <StatusBadge {...CONTENT_VERIFICATION_META[submission.verification_status]} />
                          ) : null}
                          <StatusBadge {...CONTENT_STATUS_META[submission.status]} />
                        </div>
                      </div>
                      {submission.view_count != null ? (
                        <p className="text-xs text-muted-foreground">
                          {compactNumber.format(submission.view_count)} views
                          {submission.like_count != null
                            ? ` · ${compactNumber.format(submission.like_count)} likes`
                            : ""}
                          {submission.last_checked_at
                            ? ` · checked ${formatDateTime(submission.last_checked_at)}`
                            : ""}
                        </p>
                      ) : null}
                      {submission.caption_note ? (
                        <p className="text-xs text-muted-foreground">“{submission.caption_note}”</p>
                      ) : null}
                      {submission.proofUrls.length ? (
                        <div className="flex flex-wrap gap-2">
                          {submission.proofUrls.map((proof, index) =>
                            proof.url ? (
                              <a key={index} href={proof.url} target="_blank" rel="noreferrer">
                                <img
                                  src={proof.url}
                                  alt={`Content proof ${index + 1}`}
                                  className="h-24 w-auto rounded-md border object-cover"
                                />
                              </a>
                            ) : null,
                          )}
                        </div>
                      ) : null}
                      {submission.review_note ? (
                        <p className="text-xs text-muted-foreground">Note sent: {submission.review_note}</p>
                      ) : null}
                      {submission.status === "submitted" ? (
                        <ContentReview
                          bookingId={booking.id}
                          submissionId={submission.id}
                          paymentCents={booking.creator_payment_cents}
                          alreadyPaid={["charged", "waived"].includes(paymentRecord?.funding_status ?? "")}
                          cardLast4={payCard?.last4 ?? null}
                          lastChargeError={paymentRecord?.funding_status === "failed" ? paymentRecord.funding_failure : null}
                        />
                      ) : null}
                    </div>
                  ))
                )}
                {paymentRecord?.status === "failed" ? (
                  <div className="rounded-lg border border-red-500/40 p-3">
                    <p className="text-red-300">
                      Payout failed: {paymentRecord.failure_reason ?? "unknown error"}
                    </p>
                    <RetryPayoutButton bookingId={booking.id} />
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <TermsBreakdown
            statedTicketValueCents={booking.stated_ticket_value_cents}
            depositPercentage={booking.deposit_percentage}
            ticketCount={booking.ticket_count}
            authorizationAmountCents={booking.authorization_amount_cents}
            creatorPaymentCents={booking.creator_payment_cents}
          />
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Money status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Hold</span>
                {booking.authorization_amount_cents === 0 ? (
                  <StatusBadge label="No deposit" tone="neutral" />
                ) : (
                  <StatusBadge {...AUTHORIZATION_STATUS_META[activeAuth?.status ?? "not_scheduled"]} />
                )}
              </div>
              {activeAuth?.scheduled_for && activeAuth.status === "scheduled" ? (
                <p className="text-xs text-muted-foreground">
                  Placement scheduled {formatDateTime(activeAuth.scheduled_for)}
                </p>
              ) : null}
              {activeAuth?.status === "authorized" && activeAuth.expires_at ? (
                <p className="text-xs text-muted-foreground">
                  Expires on its own in {hoursLeft(activeAuth.expires_at)} hours
                </p>
              ) : null}
              {activeAuth?.capture_amount_cents ? (
                <p className="text-xs text-muted-foreground">
                  Captured {formatCents(activeAuth.capture_amount_cents)}
                </p>
              ) : null}
              {booking.creator_payment_cents > 0 ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Creator payment</span>
                  <StatusBadge {...CREATOR_PAYMENT_STATUS_META[paymentRecord?.status ?? "not_required"]} />
                </div>
              ) : null}
              {paymentRecord?.funded_at && paymentRecord.funding_status === "charged" ? (
                <p className="text-xs text-muted-foreground">
                  {formatCents(paymentRecord.funding_amount_cents ?? paymentRecord.amount_cents)} charged to your card{" "}
                  {formatDateTime(paymentRecord.funded_at)}
                </p>
              ) : null}
              {paymentRecord?.refunded_at ? (
                <p className="text-xs text-muted-foreground">
                  {formatCents(paymentRecord.funding_amount_cents ?? paymentRecord.amount_cents)} refunded to your card{" "}
                  {formatDateTime(paymentRecord.refunded_at)}
                </p>
              ) : null}
              {booking.cancel_reason ? (
                <p className="text-xs text-muted-foreground">Cancel reason: {booking.cancel_reason}</p>
              ) : null}
            </CardContent>
          </Card>

          {["awaiting_acceptance", "awaiting_payment_method", "confirmed", "authorization_failed"].includes(
            booking.status,
          ) ? (
            <CancelBookingDialog bookingId={booking.id} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
