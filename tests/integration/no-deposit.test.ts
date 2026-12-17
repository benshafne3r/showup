import { describe, expect, it } from "vitest";
import { approveRequest, createRequest } from "@/server/services/requests";
import { acceptBooking } from "@/server/services/bookings";
import { markAttended } from "@/server/services/attendance";
import { validDepositCents } from "@/server/services/opportunities";
import { db } from "./fixtures";

/**
 * A $0 deposit: creators accept without a card, nothing is ever held (Stripe
 * refuses $0), and attendance still closes the booking out cleanly.
 */
describe("no-deposit shows", () => {
  it("allow $0, or $1 to $2,000, per ticket", () => {
    expect(validDepositCents(0)).toBe(true);
    expect(validDepositCents(50)).toBe(false);
    expect(validDepositCents(100)).toBe(true);
    expect(validDepositCents(200_000)).toBe(true);
    expect(validDepositCents(200_001)).toBe(false);
  });

  it("let a creator with no card accept, hold nothing, and still mark attendance", async () => {
    const { data: owner } = await db.from("users").select("id").eq("email", "label.owner@demo.showup.test").single();
    const { data: member } = await db.from("company_members").select("company_id").eq("user_id", owner!.id).single();
    const companyId = member!.company_id;
    const { data: leo } = await db.from("users").select("id").eq("email", "creator.leo@demo.showup.test").single();
    const { count: cards } = await db
      .from("payment_methods")
      .select("id", { count: "exact", head: true })
      .eq("user_id", leo!.id);
    expect(cards).toBe(0);

    // Tonight's show, so the (empty) hold is already due and attendance can be marked.
    const { data: artist } = await db.from("artists").select("id").eq("company_id", companyId).limit(1).single();
    const { data: venue } = await db.from("venues").select("id").limit(1).single();
    const today = new Date().toISOString().slice(0, 10);
    const { data: show } = await db
      .from("shows")
      .insert({ company_id: companyId, artist_id: artist!.id, venue_id: venue!.id, date: today, status: "published" })
      .select("id")
      .single();
    const { data: opp } = await db
      .from("show_opportunities")
      .insert({
        show_id: show!.id,
        company_id: companyId,
        stated_ticket_value_cents: 0,
        deposit_percentage: 100,
        tickets_total: 2,
        application_deadline: new Date(Date.now() + 3_600_000).toISOString(),
        published_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    const request = await createRequest({ creatorId: leo!.id, opportunityId: opp!.id, ticketCount: 1, message: "hi" });
    expect(request.ok).toBe(true);
    const reviewer = { id: owner!.id, role: "label" };
    const approved = await approveRequest({ requestId: (request as { requestId: string }).requestId, reviewer, companyId });
    expect(approved.ok).toBe(true);
    const bookingId = (approved as { bookingId: string }).bookingId;

    expect(await acceptBooking({ creatorId: leo!.id, bookingId, agreedToTerms: true })).toEqual({ ok: true });
    const { data: booking } = await db
      .from("bookings")
      .select("status, authorization_amount_cents")
      .eq("id", bookingId)
      .single();
    expect(booking).toMatchObject({ status: "confirmed", authorization_amount_cents: 0 });
    const { data: holds } = await db.from("authorization_records").select("status").eq("booking_id", bookingId);
    expect(holds?.map((h) => h.status)).toEqual(["canceled"]);
    const { count: providerCalls } = await db
      .from("payment_operations")
      .select("id", { count: "exact", head: true })
      .eq("kind", "authorize")
      .in("authorization_record_id", (await db.from("authorization_records").select("id").eq("booking_id", bookingId)).data!.map((h) => h.id));
    expect(providerCalls).toBe(0);

    expect(await markAttended({ bookingId, companyId, reviewer })).toEqual({ ok: true });
    const { data: after } = await db.from("bookings").select("status, attendance_state").eq("id", bookingId).single();
    expect(after!.attendance_state).toBe("approved");
  });
});
