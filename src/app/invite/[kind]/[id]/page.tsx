import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { serviceDb } from "@/server/db/service";
import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { formatShowDate, formatShowDateLong, formatShowTime } from "@/lib/dates";
import { depositPerTicketCents, formatCents } from "@/lib/money";
import { Ticket, CalendarCheck, Camera, ArrowRight } from "lucide-react";

export const dynamic = "force-dynamic";

type Params = { kind: string; id: string };

type Artist = { name: string; genre: string | null; image_url: string | null };

type ShowRow = {
  id: string;
  date: string;
  status: string;
  doors_time: string | null;
  start_time: string | null;
  hide_venue_until_approved: boolean;
  image_url: string | null;
  venues: { name: string; address: string | null; city: string; state: string | null } | null;
  show_opportunities: {
    published_at: string | null;
    tickets_total: number;
    tickets_claimed: number;
    plus_one_allowed: boolean;
    creator_payment_cents: number;
    stated_ticket_value_cents: number;
    deposit_percentage: number;
    notes: string | null;
  } | null;
};

const SHOW_FIELDS = `id, date, status, doors_time, start_time, hide_venue_until_approved, image_url,
  venues(name, address, city, state),
  show_opportunities(published_at, tickets_total, tickets_claimed, plus_one_allowed, creator_payment_cents,
    stated_ticket_value_cents, deposit_percentage, notes)`;

const isOpen = (s: ShowRow) => s.status === "published" && !!s.show_opportunities?.published_at;

async function loadInvite(kind: string, id: string) {
  const db = serviceDb();

  if (kind === "tour") {
    const { data } = await db
      .from("tours")
      .select(`id, name, description, artists(name, genre, image_url), shows(${SHOW_FIELDS})`)
      .eq("id", id)
      .maybeSingle();
    if (!data?.artists) return null;
    const shows = ((data.shows ?? []) as ShowRow[]).filter(isOpen).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!shows.length) return null; // nothing publicly published to invite to
    return {
      artist: data.artists as Artist,
      heading: data.name,
      about: data.description?.trim() || shows[0].show_opportunities?.notes?.trim() || "",
      shows,
      applyHref: `/sign-up?next=${encodeURIComponent(`/creator/shows/${shows[0].id}`)}`,
    };
  }

  if (kind === "show") {
    const { data } = await db
      .from("shows")
      .select(`${SHOW_FIELDS}, artists(name, genre, image_url), tours(description)`)
      .eq("id", id)
      .maybeSingle();
    const show = data as (ShowRow & { artists: Artist | null; tours: { description: string | null } | null }) | null;
    if (!show?.artists || !isOpen(show)) return null;
    return {
      artist: show.artists,
      heading: `${show.artists.name} @ ${show.hide_venue_until_approved ? show.venues?.city ?? "" : show.venues?.name ?? ""}`,
      about: show.show_opportunities?.notes?.trim() || show.tours?.description?.trim() || "",
      shows: [show as ShowRow],
      applyHref: `/sign-up?next=${encodeURIComponent(`/creator/shows/${show.id}`)}`,
    };
  }

  return null;
}

/** "The Moroccan Lounge, Los Angeles, CA", or just the city for a secret location. */
function place(show: ShowRow): string {
  const v = show.venues;
  if (!v) return "";
  const city = [v.city, v.state].filter(Boolean).join(", ");
  return show.hide_venue_until_approved ? city : [v.name, city].filter(Boolean).join(", ");
}

function times(show: ShowRow): string {
  const doors = formatShowTime(show.doors_time);
  const start = formatShowTime(show.start_time);
  return [doors ? `Doors ${doors}` : "", start ? `Show ${start}` : ""].filter(Boolean).join(" · ");
}

function deposit(show: ShowRow): number {
  const o = show.show_opportunities;
  return o ? depositPerTicketCents(o.stated_ticket_value_cents, o.deposit_percentage) : 0;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { kind, id } = await params;
  const invite = await loadInvite(kind, id);
  if (!invite) return { title: "Invite" };
  const title = `${invite.artist.name}: free tickets on ${BRAND.name}`;
  return { title, description: `You're invited: ${invite.heading}. ${BRAND.tagline}` };
}

export default async function InvitePage({ params }: { params: Promise<Params> }) {
  const { kind, id } = await params;
  const invite = await loadInvite(kind, id);
  if (!invite) notFound();

  const { artist, heading, about, shows, applyHref } = invite;
  const first = shows[0];
  const single = shows.length === 1;
  const opp = first.show_opportunities;
  const ticketsLeft = opp ? Math.max(0, opp.tickets_total - opp.tickets_claimed) : 0;
  const depositCents = deposit(first);
  const anyDeposit = shows.some((s) => deposit(s) > 0);
  const image = first.image_url ?? artist.image_url;

  const details: { label: string; value: string }[] = single
    ? [
        { label: "Date", value: formatShowDateLong(first.date) },
        ...(times(first) ? [{ label: "Time", value: times(first) }] : []),
        {
          label: "Venue",
          value: first.hide_venue_until_approved
            ? `${place(first)} (venue shared once you're approved)`
            : [
                first.venues?.name,
                [first.venues?.address, first.venues?.city, first.venues?.state].filter(Boolean).join(", "),
              ]
                .filter(Boolean)
                .join("\n"),
        },
        {
          label: "Tickets",
          value: ticketsLeft > 0 ? `${ticketsLeft} left${opp?.plus_one_allowed ? " · +1 allowed" : ""}` : "All claimed",
        },
        {
          label: "Deposit",
          value: depositCents > 0 ? `${formatCents(depositCents)} per ticket, released when you attend` : "None",
        },
        ...(opp && opp.creator_payment_cents > 0
          ? [{ label: "Paid content", value: `${formatCents(opp.creator_payment_cents)} for posting about the show` }]
          : []),
      ]
    : [];

  return (
    <div className="gradient-stage flex min-h-screen flex-col">
      <header className="p-6">
        <Link href="/" aria-label={`${BRAND.name} home`}>
          <Logo />
        </Link>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 pb-16">
        {/* Hero */}
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="artist-card-img relative h-56 w-full overflow-hidden sm:h-64">
            {image ? (
              <Image
                src={image}
                alt={artist.name}
                fill
                sizes="(max-width: 768px) 100vw, 672px"
                // Artist photos are mostly portraits: keep faces in frame, not chins.
                className="object-cover object-[center_25%]"
                priority
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5">
              <p className="text-xs font-semibold tracking-wide text-white/85 uppercase">
                You&rsquo;re invited
              </p>
              <h1 className="text-2xl font-bold text-white drop-shadow">{heading}</h1>
              <p className="text-sm text-white/80">
                {single
                  ? [formatShowDate(first.date), first.venues?.city].filter(Boolean).join(" · ")
                  : `${shows.length} dates`}
              </p>
            </div>
          </div>

          <div className="space-y-5 p-6">
            {about ? <p className="text-sm whitespace-pre-line text-muted-foreground">{about}</p> : null}

            {single ? (
              <dl className="divide-y rounded-lg border text-sm">
                {details.map((d) => (
                  <div key={d.label} className="grid grid-cols-[4.75rem_1fr] gap-3 px-4 py-2.5 sm:grid-cols-[6.5rem_1fr]">
                    <dt className="text-muted-foreground">{d.label}</dt>
                    <dd className="whitespace-pre-line tabular-nums">{d.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <ul className="divide-y rounded-lg border text-sm">
                {shows.map((s) => (
                  <li key={s.id} className="grid grid-cols-[6.5rem_1fr] gap-3 px-4 py-2.5">
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <CalendarCheck className="size-3.5 text-primary" aria-hidden />
                      {formatShowDate(s.date)}
                    </span>
                    <span>
                      {place(s)}
                      {times(s) ? <span className="text-muted-foreground"> · {times(s)}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <Button asChild size="lg" className="w-full">
              <Link href={applyHref}>
                Apply for free tickets <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Already have a {BRAND.name} account?{" "}
              <Link href="/sign-in" className="text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>

        {/* The concept */}
        <div className="mt-8 space-y-4">
          <h2 className="text-lg font-semibold">How {BRAND.name} works</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: Ticket, title: "Free tickets", body: "Labels comp your spot at the show, at no cost to you." },
              {
                icon: CalendarCheck,
                title: "Just show up",
                body: anyDeposit
                  ? "Attend and check in. That releases the hold on your card."
                  : "Attend and check in at the show.",
              },
              { icon: Camera, title: "Optional posts", body: "Share a reel or story if it's part of the offer, and get paid." },
            ].map((step) => (
              <div key={step.title} className="rounded-xl border bg-card/60 p-4">
                <step.icon className="size-5 text-primary" aria-hidden />
                <p className="mt-2 font-medium">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.body}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{BRAND.description}</p>
        </div>
      </main>
    </div>
  );
}
