import "server-only";

import { serviceDb } from "@/server/db/service";
import { audit } from "./audit";
import { notify } from "./notifications";
import { cancelBooking } from "./bookings";
import { getPlatformSettings } from "./settings";
import { releaseAuthorization, scheduleAuthorizationForBooking } from "./payments";
import { uploadFile, publicFileUrl } from "./uploads";

/** Artists, venues, tours, shows — label catalog management. */

/**
 * Download a remote image (e.g. a Spotify artist photo) into a File so it can
 * flow through the same validated upload path as a user-picked file. Returns
 * null on any failure so a missing photo never blocks saving the artist.
 */
async function fetchRemoteImage(url: string): Promise<File | null> {
  if (!/^https:\/\//.test(url)) return null;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return null;
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const buf = await res.arrayBuffer();
    return new File([buf], `spotify.${ext}`, { type });
  } catch {
    return null;
  }
}

export async function upsertArtist(input: {
  companyId: string;
  actor: { id: string; role: string };
  artistId?: string;
  name: string;
  genre: string;
  bio?: string;
  instagramHandle?: string;
  spotifyUrl?: string;
  imageFile?: File | null;
  /** A remote image URL (Spotify photo) to fetch + store when no file is given. */
  remoteImageUrl?: string;
}): Promise<{ ok: true; artistId: string } | { ok: false; error: string }> {
  const db = serviceDb();

  let imageUrl: string | undefined;
  const file =
    input.imageFile && input.imageFile.size > 0
      ? input.imageFile
      : input.remoteImageUrl
        ? await fetchRemoteImage(input.remoteImageUrl)
        : null;
  if (file) {
    const path = await uploadFile("artist-images", input.companyId, file);
    imageUrl = publicFileUrl("artist-images", path);
  }

  if (input.artistId) {
    const { data, error } = await db
      .from("artists")
      .update({
        name: input.name,
        genre: input.genre,
        bio: input.bio ?? "",
        instagram_handle: input.instagramHandle || null,
        spotify_url: input.spotifyUrl || null,
        ...(imageUrl ? { image_url: imageUrl } : {}),
      })
      .eq("id", input.artistId)
      .eq("company_id", input.companyId)
      .select("id")
      .maybeSingle();
    if (error || !data) return { ok: false, error: error?.message ?? "Artist not found" };
    return { ok: true, artistId: data.id };
  }

  const { data, error } = await db
    .from("artists")
    .insert({
      company_id: input.companyId,
      name: input.name,
      genre: input.genre,
      bio: input.bio ?? "",
      instagram_handle: input.instagramHandle || null,
      spotify_url: input.spotifyUrl || null,
      image_url: imageUrl ?? null,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };

  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "artist.create",
    entityType: "artist",
    entityId: data.id,
    companyId: input.companyId,
    metadata: { name: input.name },
  });
  return { ok: true, artistId: data.id };
}

/**
 * The company's existing artist for a Spotify pick: same Spotify link, or the
 * same name with no link yet.
 */
export async function findCompanyArtist(
  companyId: string,
  name: string,
  spotifyUrl: string,
): Promise<{ id: string; spotify_url: string | null } | null> {
  const { data: artists, error } = await serviceDb().from("artists").select("id, name, spotify_url").eq("company_id", companyId);
  if (error) throw new Error(`artists: ${error.message}`);
  const lower = name.trim().toLowerCase();
  return (
    artists.find((a) => spotifyUrl && a.spotify_url === spotifyUrl) ??
    artists.find((a) => !a.spotify_url && a.name.trim().toLowerCase() === lower) ??
    null
  );
}

/**
 * The company's artist for a Spotify pick: the one they already have, else a
 * new one with the Spotify photo.
 */
export async function artistFromSpotify(input: {
  companyId: string;
  actor: { id: string; role: string };
  name: string;
  genre: string;
  bio: string;
  instagramHandle: string;
  spotifyUrl: string;
  imageUrl: string;
}): Promise<{ ok: true; artistId: string } | { ok: false; error: string }> {
  const match = await findCompanyArtist(input.companyId, input.name, input.spotifyUrl);
  if (match) {
    if (!match.spotify_url && input.spotifyUrl) {
      await serviceDb().from("artists").update({ spotify_url: input.spotifyUrl }).eq("id", match.id);
    }
    return { ok: true, artistId: match.id };
  }
  return upsertArtist({
    companyId: input.companyId,
    actor: input.actor,
    name: input.name.trim(),
    genre: input.genre,
    bio: input.bio,
    instagramHandle: input.instagramHandle,
    spotifyUrl: input.spotifyUrl,
    remoteImageUrl: input.imageUrl || undefined,
  });
}

export async function upsertTour(input: {
  companyId: string;
  actor: { id: string; role: string };
  tourId?: string;
  artistId: string;
  name: string;
  description?: string;
  startsOn?: string;
  endsOn?: string;
}): Promise<{ ok: true; tourId: string } | { ok: false; error: string }> {
  const db = serviceDb();

  const { data: artist } = await db
    .from("artists")
    .select("id")
    .eq("id", input.artistId)
    .eq("company_id", input.companyId)
    .maybeSingle();
  if (!artist) return { ok: false, error: "Artist not found in your company" };
  if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) {
    return { ok: false, error: "The tour's end date can't be before its start date" };
  }

  const values = {
    company_id: input.companyId,
    artist_id: input.artistId,
    name: input.name,
    description: input.description ?? "",
    starts_on: input.startsOn || null,
    ends_on: input.endsOn || null,
  };

  if (input.tourId) {
    const { data, error } = await db
      .from("tours")
      .update(values)
      .eq("id", input.tourId)
      .eq("company_id", input.companyId)
      .select("id")
      .maybeSingle();
    if (error || !data) return { ok: false, error: error?.message ?? "Tour not found" };
    return { ok: true, tourId: data.id };
  }

  const { data, error } = await db.from("tours").insert(values).select("id").single();
  if (error) return { ok: false, error: error.message };
  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "tour.create",
    entityType: "tour",
    entityId: data.id,
    companyId: input.companyId,
    metadata: { name: input.name },
  });
  return { ok: true, tourId: data.id };
}

/** An exact, case-insensitive ilike match (no % or _ wildcards from user input). */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

async function findOrCreateVenue(input: {
  companyId: string;
  name: string;
  city: string;
  state?: string;
  address?: string;
  capacity?: number;
}): Promise<string> {
  const db = serviceDb();
  // Venues belong to the label that added them: another label's row (its
  // address, its check-in pin) is never matched or edited.
  const { data: matches, error: findErr } = await db
    .from("venues")
    .select("id, address")
    .eq("created_by_company", input.companyId)
    .ilike("name", escapeLike(input.name))
    .ilike("city", escapeLike(input.city))
    .order("created_at", { ascending: true })
    .limit(1);
  if (findErr) throw new Error(`find venue: ${findErr.message}`);
  const existing = matches[0];
  if (existing) {
    // A newly supplied street address replaces the old one and re-triggers
    // geocoding (the venue's pin drives location check-in).
    const address = input.address?.trim();
    if (address && address !== existing.address) {
      await db
        .from("venues")
        .update({ address, latitude: null, longitude: null, geocoded_at: null, geocode_source: null })
        .eq("id", existing.id);
    }
    return existing.id;
  }

  const { data, error } = await db
    .from("venues")
    .insert({
      name: input.name,
      city: input.city,
      state: input.state || null,
      address: input.address || null,
      capacity: input.capacity || null,
      created_by_company: input.companyId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function upsertShow(input: {
  companyId: string;
  actor: { id: string; role: string };
  showId?: string;
  artistId: string;
  tourId?: string;
  venue: { name: string; city: string; state?: string; address?: string; capacity?: number };
  date: string;
  doorsTime?: string;
  startTime?: string;
  title?: string;
  ticketDeliveryMethod: "will_call" | "digital_transfer" | "guest_list" | "box_office";
  imageFile?: File | null;
  // When true, creators see only the city until they're approved for the show.
  hideVenueUntilApproved?: boolean;
}): Promise<{ ok: true; showId: string } | { ok: false; error: string }> {
  const db = serviceDb();

  const { data: artist } = await db
    .from("artists")
    .select("id, image_url")
    .eq("id", input.artistId)
    .eq("company_id", input.companyId)
    .maybeSingle();
  if (!artist) return { ok: false, error: "Artist not found in your company" };

  if (input.tourId) {
    const { data: tour } = await db
      .from("tours")
      .select("id")
      .eq("id", input.tourId)
      .eq("company_id", input.companyId)
      .eq("artist_id", input.artistId)
      .maybeSingle();
    if (!tour) return { ok: false, error: "Tour not found for this artist" };
  }

  let existing: { id: string; date: string; status: string } | null = null;
  if (input.showId) {
    const { data } = await db
      .from("shows")
      .select("id, date, status")
      .eq("id", input.showId)
      .eq("company_id", input.companyId)
      .maybeSingle();
    if (!data) return { ok: false, error: "Show not found" };
    if (data.status === "canceled" || data.status === "completed") {
      return { ok: false, error: "This show can no longer be edited" };
    }
    existing = data;
  }

  const venueId = await findOrCreateVenue({ companyId: input.companyId, ...input.venue });

  let imageUrl: string | undefined;
  if (input.imageFile && input.imageFile.size > 0) {
    const path = await uploadFile("artist-images", input.companyId, input.imageFile);
    imageUrl = publicFileUrl("artist-images", path);
  }

  const values = {
    company_id: input.companyId,
    artist_id: input.artistId,
    tour_id: input.tourId || null,
    venue_id: venueId,
    title: input.title || null,
    date: input.date,
    doors_time: input.doorsTime || null,
    start_time: input.startTime || null,
    ticket_delivery_method: input.ticketDeliveryMethod,
    ...(imageUrl ? { image_url: imageUrl } : {}),
    // Only write when explicitly set, so edits that omit it don't reset the flag.
    ...(input.hideVenueUntilApproved !== undefined
      ? { hide_venue_until_approved: input.hideVenueUntilApproved }
      : {}),
  };

  if (existing) {
    const dateChanged = existing.date !== input.date && existing.status === "published";
    const { error } = await db
      .from("shows")
      .update(values)
      .eq("id", existing.id)
      .in("status", ["draft", "published", "postponed"]);
    if (error) return { ok: false, error: error.message };
    if (dateChanged) await postponeShowInternal(existing.id, existing.date, input.actor);
    return { ok: true, showId: existing.id };
  }

  const { data, error } = await db
    .from("shows")
    .insert({ ...values, status: "draft" })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "show.create",
    entityType: "show",
    entityId: data.id,
    companyId: input.companyId,
    metadata: { date: input.date },
  });
  return { ok: true, showId: data.id };
}

/**
 * Cancel a show: cancels all active bookings (releasing holds), cancels
 * scheduled authorizations, notifies everyone, audits the action. Running it
 * again on a canceled show retries any booking a first run didn't finish.
 */
export async function cancelShow(input: {
  showId: string;
  actor: { id: string | null; role: string };
  companyId: string;
  reason: string;
}): Promise<{ ok: true; canceledBookings: number } | { ok: false; error: string }> {
  const db = serviceDb();
  const { data: show } = await db
    .from("shows")
    .update({
      status: "canceled",
      canceled_at: new Date().toISOString(),
      cancel_reason: input.reason,
    })
    .eq("id", input.showId)
    .eq("company_id", input.companyId)
    .in("status", ["draft", "published", "postponed"])
    .select("id, artists(name)")
    .maybeSingle();
  const { data: alreadyCanceled } = show
    ? { data: null }
    : await db
        .from("shows")
        .select("id, artists(name)")
        .eq("id", input.showId)
        .eq("company_id", input.companyId)
        .eq("status", "canceled")
        .maybeSingle();
  const target = show ?? alreadyCanceled;
  if (!target) return { ok: false, error: "Show cannot be canceled in its current state" };

  const { data: bookings } = await db
    .from("bookings")
    .select("id, creator_id")
    .eq("show_id", input.showId)
    .in("status", [
      "awaiting_acceptance",
      "awaiting_payment_method",
      "confirmed",
      "authorization_failed",
      "no_show_review",
      "disputed",
    ]);

  let canceled = 0;
  let failed = 0;
  for (const booking of bookings ?? []) {
    const result = await cancelBooking({
      bookingId: booking.id,
      actor: input.actor,
      reason: `Show canceled: ${input.reason}`,
    }).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : String(err) }));
    if (!result.ok) {
      failed++;
      console.error(`cancelShow ${input.showId}: booking ${booking.id} not canceled:`, result.error);
      continue;
    }
    canceled++;
    await notify({
      userId: booking.creator_id,
      type: "show_canceled",
      title: `${target.artists?.name ?? "A show"} was canceled`,
      body: "Your booking has been canceled and any temporary hold released. You will not be charged.",
      link: `/creator/bookings/${booking.id}`,
    });
  }

  // Expire outstanding requests.
  await db
    .from("show_requests")
    .update({ status: "expired", expired_at: new Date().toISOString() })
    .eq("show_id", input.showId)
    .in("status", ["pending", "waitlisted"]);

  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "show.cancel",
    entityType: "show",
    entityId: input.showId,
    companyId: input.companyId,
    metadata: { reason: input.reason, canceledBookings: canceled, failedBookings: failed },
  });
  if (failed) {
    return {
      ok: false,
      error: `Show canceled, but ${failed} booking${failed === 1 ? "" : "s"} couldn't be released. Cancel the show again to retry.`,
    };
  }
  return { ok: true, canceledBookings: canceled };
}

/** Postpone: new date, reschedule pending authorizations, notify creators. */
async function postponeShowInternal(
  showId: string,
  oldDate: string,
  actor: { id: string | null; role: string },
) {
  const db = serviceDb();
  const { data: show } = await db
    .from("shows")
    .select("id, date, company_id, artists(name)")
    .eq("id", showId)
    .single();
  if (!show) return;

  // Stays published (still taking requests and invites); postponed_from is
  // what tells creators the date moved.
  await db.from("shows").update({ postponed_from: oldDate }).eq("id", showId);

  const settings = await getPlatformSettings();
  const newScheduled = new Date(`${show.date}T00:00:00`);
  newScheduled.setDate(newScheduled.getDate() - settings.authorizationWindowDays);

  const { data: bookings } = await db
    .from("bookings")
    .select("id, creator_id")
    .eq("show_id", showId)
    .in("status", ["confirmed", "awaiting_acceptance", "awaiting_payment_method", "authorization_failed"]);

  for (const booking of bookings ?? []) {
    await db
      .from("authorization_records")
      .update({ scheduled_for: newScheduled.toISOString() })
      .eq("booking_id", booking.id)
      .eq("status", "scheduled");
    // A hold already on the card was timed for the old date and would expire
    // before the new one: release it and schedule a fresh hold.
    if (newScheduled.getTime() > Date.now()) {
      const { data: active } = await db
        .from("authorization_records")
        .select("id")
        .eq("booking_id", booking.id)
        .eq("status", "authorized")
        .maybeSingle();
      if (active) {
        const released = await releaseAuthorization(active.id, actor);
        if (released.ok) await scheduleAuthorizationForBooking(booking.id);
      }
    }
    await notify({
      userId: booking.creator_id,
      type: "show_postponed",
      title: `${show.artists?.name ?? "A show"} was postponed`,
      body: `New date: ${show.date}. Your booking carries over. Message the team if you can't make it.`,
      link: `/creator/bookings/${booking.id}`,
    });
  }

  await audit({
    actorId: actor.id,
    actorRole: actor.role,
    action: "show.postpone",
    entityType: "show",
    entityId: showId,
    companyId: show.company_id,
    metadata: { oldDate, newDate: show.date },
  });
}

// ── Delete tour / show (hard delete, guarded against bookings) ────────────

/**
 * Sorts shows for a delete. Any live booking blocks it. Bookings that ended
 * before money moved (invites or approvals canceled or run out before anyone
 * accepted) go with their show. A show whose bookings have hold or payment
 * records is kept for the books (it must be canceled or over).
 */
async function sortShowsForDelete(
  db: ReturnType<typeof serviceDb>,
  shows: { id: string; status: string }[],
): Promise<{ blocked: true } | { blocked: false; remove: string[]; keep: string[] }> {
  if (!shows.length) return { blocked: false, remove: [], keep: [] };
  const { data: bookings, error } = await db
    .from("bookings")
    .select("show_id, status, authorization_records(id), creator_payment_records(id)")
    .in(
      "show_id",
      shows.map((s) => s.id),
    );
  if (error) throw new Error(`bookings: ${error.message}`);
  if (bookings.some((b) => b.status !== "canceled" && b.status !== "completed")) return { blocked: true };
  const has = (rows: unknown) => (Array.isArray(rows) ? rows.length > 0 : rows != null);
  const paid = new Set(
    bookings.filter((b) => has(b.authorization_records) || has(b.creator_payment_records)).map((b) => b.show_id),
  );
  const keep = shows.filter((s) => paid.has(s.id));
  if (keep.some((s) => s.status !== "canceled" && s.status !== "completed")) return { blocked: true };
  return { blocked: false, remove: shows.filter((s) => !paid.has(s.id)).map((s) => s.id), keep: keep.map((s) => s.id) };
}

/** Deletes shows (and their canceled, never-accepted bookings). Cascades to opportunities, requests, threads. */
async function removeShows(db: ReturnType<typeof serviceDb>, showIds: string[]): Promise<string | null> {
  if (!showIds.length) return null;
  const { error: bookingErr } = await db.from("bookings").delete().in("show_id", showIds).eq("status", "canceled");
  if (bookingErr) return bookingErr.message;
  const { error } = await db.from("shows").delete().in("id", showIds);
  return error?.message ?? null;
}

export async function deleteTour(input: {
  tourId: string;
  companyId: string;
  actor: { id: string; role: string };
}): Promise<{ ok: true; deletedShows: number } | { ok: false; error: string }> {
  const db = serviceDb();
  const { data: tour } = await db
    .from("tours")
    .select("id, name")
    .eq("id", input.tourId)
    .eq("company_id", input.companyId)
    .maybeSingle();
  if (!tour) return { ok: false, error: "Tour not found" };

  const { data: shows } = await db
    .from("shows")
    .select("id, status")
    .eq("tour_id", input.tourId)
    .eq("company_id", input.companyId);
  const sorted = await sortShowsForDelete(db, shows ?? []);
  if (sorted.blocked) return { ok: false, error: "Some shows have creator bookings. Cancel those shows first." };
  const removeErr = await removeShows(db, sorted.remove);
  if (removeErr) return { ok: false, error: removeErr };

  // Kept shows (payment history) stay as canceled one-offs: tour_id is set null.
  const { error } = await db
    .from("tours")
    .delete()
    .eq("id", input.tourId)
    .eq("company_id", input.companyId);
  if (error) return { ok: false, error: error.message };

  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "tour.delete",
    entityType: "tour",
    entityId: input.tourId,
    companyId: input.companyId,
    metadata: { name: tour.name, deletedShows: sorted.remove.length, keptShows: sorted.keep },
  });
  return { ok: true, deletedShows: sorted.remove.length };
}

export async function deleteShow(input: {
  showId: string;
  companyId: string;
  actor: { id: string; role: string };
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = serviceDb();
  const { data: show } = await db
    .from("shows")
    .select("id, status")
    .eq("id", input.showId)
    .eq("company_id", input.companyId)
    .maybeSingle();
  if (!show) return { ok: false, error: "Show not found" };

  const sorted = await sortShowsForDelete(db, [show]);
  if (sorted.blocked) return { ok: false, error: "This show has creator bookings. Cancel it instead." };
  if (sorted.keep.length) return { ok: false, error: "This show has payment history, so it's kept for your records." };
  const removeErr = await removeShows(db, sorted.remove);
  if (removeErr) return { ok: false, error: removeErr };

  await audit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "show.delete",
    entityType: "show",
    entityId: input.showId,
    companyId: input.companyId,
    metadata: {},
  });
  return { ok: true };
}
