import "server-only";

import { serviceDb } from "@/server/db/service";
import { authorizationAmountCents } from "@/lib/money";
import { audit } from "./audit";
import { getPlatformSettings } from "./settings";
import type { Database } from "@/lib/database.types";

type DeliverablePlatform = Database["public"]["Enums"]["deliverable_platform"];

export type DeliverableInput = {
  platform: DeliverablePlatform;
  quantity: number;
  description: string;
};

const DEPOSIT_RANGE_ERROR = "Set a deposit of $0, or between $1 and $2,000 per ticket";

/**
 * $0 means no deposit: creators accept without a card and nothing is held.
 * Otherwise $1 to $2,000 (Stripe can't hold less than $0.50).
 */
export function validDepositCents(cents: number): boolean {
  return cents === 0 || (cents >= 100 && cents <= 200_000);
}

/**
 * One opportunity per show. Labels set a deposit per ticket, stored as the
 * stated value at 100% so the hold math (value × tickets × %) is unchanged.
 */
export async function upsertOpportunity(input: {
  companyId: string;
  actor: { id: string; role: string };
  showId: string;
  statedTicketValueCents: number;
  depositPercentage: number;
  creatorPaymentCents: number;
  plusOneAllowed: boolean;
  ticketsTotal: number;
  applicationDeadline: string; // ISO
  contentDeadlineDays?: number;
  notes?: string;
  deliverables: DeliverableInput[];
  publish: boolean;
}): Promise<{ ok: true; opportunityId: string } | { ok: false; error: string }> {
  const db = serviceDb();

  const settings = await getPlatformSettings();
  const depositCents = Math.round((input.statedTicketValueCents * input.depositPercentage) / 100);
  if (!validDepositCents(depositCents)) return { ok: false, error: DEPOSIT_RANGE_ERROR };

  const { data: show } = await db
    .from("shows")
    .select("id, status, company_id")
    .eq("id", input.showId)
    .eq("company_id", input.companyId)
    .maybeSingle();
  if (!show) return { ok: false, error: "Show not found" };
  if (["canceled", "completed"].includes(show.status)) {
    return { ok: false, error: "This show can no longer be edited" };
  }

  const { data: existing } = await db
    .from("show_opportunities")
    .select("id, tickets_claimed, published_at")
    .eq("show_id", input.showId)
    .maybeSingle();

  if (existing && input.ticketsTotal < existing.tickets_claimed) {
    return {
      ok: false,
      error: `Ticket count cannot go below the ${existing.tickets_claimed} already claimed`,
    };
  }

  const values = {
    show_id: input.showId,
    company_id: input.companyId,
    stated_ticket_value_cents: input.statedTicketValueCents,
    deposit_percentage: input.depositPercentage,
    creator_payment_cents: input.creatorPaymentCents,
    plus_one_allowed: input.plusOneAllowed,
    tickets_total: input.ticketsTotal,
    application_deadline: input.applicationDeadline,
    content_deadline_days: input.contentDeadlineDays ?? settings.contentDeadlineDefaultDays,
    notes: input.notes ?? "",
  };

  let opportunityId: string;
  if (existing) {
    const { error } = await db
      .from("show_opportunities")
      .update({
        ...values,
        published_at: input.publish
          ? (existing.published_at ?? new Date().toISOString())
          : existing.published_at,
      })
      .eq("id", existing.id);
    if (error) return { ok: false, error: error.message };
    opportunityId = existing.id;
  } else {
    const { data, error } = await db
      .from("show_opportunities")
      .insert({
        ...values,
        published_at: input.publish ? new Date().toISOString() : null,
      })
      .select("id")
      .single();
    if (error) return { ok: false, error: error.message };
    opportunityId = data.id;
  }

  // Replace deliverables wholesale (simple + predictable for the MVP;
  // bookings snapshot their terms so history is unaffected).
  await db.from("deliverable_requirements").delete().eq("opportunity_id", opportunityId);
  if (input.deliverables.length > 0) {
    await db.from("deliverable_requirements").insert(
      input.deliverables.map((d) => ({
        opportunity_id: opportunityId,
        platform: d.platform,
        quantity: d.quantity,
        description: d.description,
      })),
    );
  }

  if (input.publish) {
    await db
      .from("shows")
      .update({ status: "published" })
      .eq("id", input.showId)
      .eq("status", "draft");
  }

  const invitesUpdated = existing ? await syncOpenInviteDeposits([opportunityId]) : 0;

  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: existing ? "opportunity.update" : "opportunity.create",
    entityType: "show_opportunity",
    entityId: opportunityId,
    companyId: input.companyId,
    metadata: {
      statedTicketValueCents: input.statedTicketValueCents,
      depositPercentage: input.depositPercentage,
      creatorPaymentCents: input.creatorPaymentCents,
      ticketsTotal: input.ticketsTotal,
      published: input.publish,
      invitesUpdated,
    },
  });
  return { ok: true, opportunityId };
}

/**
 * Set one deposit per ticket on every editable show of a tour (published or
 * draft, not canceled/completed). Open invites follow the new deposit;
 * confirmed bookings keep the terms they agreed to.
 */
export async function setTourDeposit(input: {
  companyId: string;
  actor: { id: string; role: string };
  tourId: string;
  depositCents: number;
}): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  if (!validDepositCents(input.depositCents)) return { ok: false, error: DEPOSIT_RANGE_ERROR };
  const db = serviceDb();
  const { data: shows } = await db
    .from("shows")
    .select("id")
    .eq("company_id", input.companyId)
    .eq("tour_id", input.tourId)
    .not("status", "in", "(canceled,completed)");
  const showIds = (shows ?? []).map((s) => s.id);
  if (!showIds.length) return { ok: true, updated: 0 };

  const { data: updated, error } = await db
    .from("show_opportunities")
    .update({ stated_ticket_value_cents: input.depositCents, deposit_percentage: 100 })
    .eq("company_id", input.companyId)
    .in("show_id", showIds)
    .select("id");
  if (error) return { ok: false, error: error.message };
  const invitesUpdated = await syncOpenInviteDeposits((updated ?? []).map((o) => o.id));

  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "tour.set_deposit",
    entityType: "tour",
    entityId: input.tourId,
    companyId: input.companyId,
    metadata: { depositCents: input.depositCents, shows: updated?.length ?? 0, invitesUpdated },
  });
  return { ok: true, updated: updated?.length ?? 0 };
}

const NOT_YET_ACCEPTED = ["awaiting_acceptance", "awaiting_payment_method"] as const;

/**
 * Carry each show's current deposit onto its invites and approvals that
 * haven't been accepted yet (the creator sees the new amount before agreeing).
 * Accepted bookings keep the hold they agreed to. Returns how many changed.
 */
export async function syncOpenInviteDeposits(opportunityIds: string[]): Promise<number> {
  if (!opportunityIds.length) return 0;
  const db = serviceDb();
  const [{ data: opps, error: oppError }, { data: open, error: openError }] = await Promise.all([
    db.from("show_opportunities").select("id, stated_ticket_value_cents, deposit_percentage").in("id", opportunityIds),
    db
      .from("bookings")
      .select("id, opportunity_id, ticket_count, stated_ticket_value_cents, deposit_percentage, authorization_amount_cents")
      .in("opportunity_id", opportunityIds)
      .in("status", [...NOT_YET_ACCEPTED]),
  ]);
  if (oppError) throw new Error(`load deposits: ${oppError.message}`);
  if (openError) throw new Error(`load open invites: ${openError.message}`);

  const byId = new Map((opps ?? []).map((o) => [o.id, o]));
  let changed = 0;
  for (const b of open ?? []) {
    const opp = byId.get(b.opportunity_id);
    if (!opp) continue;
    const hold = authorizationAmountCents(opp.stated_ticket_value_cents, b.ticket_count, opp.deposit_percentage);
    if (
      hold === b.authorization_amount_cents &&
      opp.stated_ticket_value_cents === b.stated_ticket_value_cents &&
      opp.deposit_percentage === b.deposit_percentage
    ) {
      continue;
    }
    // Only while still unaccepted: an accept in between keeps its agreed terms.
    const { data, error } = await db
      .from("bookings")
      .update({
        stated_ticket_value_cents: opp.stated_ticket_value_cents,
        deposit_percentage: opp.deposit_percentage,
        authorization_amount_cents: hold,
      })
      .eq("id", b.id)
      .in("status", [...NOT_YET_ACCEPTED])
      .select("id");
    if (error) throw new Error(`update invite deposit: ${error.message}`);
    changed += data?.length ?? 0;
  }
  return changed;
}
