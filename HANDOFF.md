# HANDOFF — ShowUp (CreatorTickets Platform)

_Last updated: 2026-11-12_

## 🚦 LIVE STATE (read this first)
Prod is **live for real** on a real domain with real payments. Owner account:
**ben@50-50ventures.com** (label). Legal entity **Show Up LLC**, California, in
`src/lib/brand.ts` (used by Terms/Privacy).

**Domains (GoDaddy DNS):**
- `www.showuptickets.com` → marketing site (Railway). `app.showuptickets.com` → sign-in + portal.
- Host split in **`src/proxy.ts`** (Next 16 renamed middleware→**proxy**), gated on
  **`PORTAL_SPLIT=on`**. Marketing auth buttons link to `NEXT_PUBLIC_APP_URL` (=`https://app.showuptickets.com`).
- Bare `showuptickets.com` needs GoDaddy **Forwarding → https://www.showuptickets.com**
  (⚠️ may still show the GoDaddy WebsiteBuilder site until that's set).
- Railway `NEXT_PUBLIC_APP_URL=https://app.showuptickets.com`. Custom-domain target **port 8080**.

**Payments — LIVE (Stripe, Show Up LLC `acct_1TqDXl2KxMbOZ5Hd`):** card saving works (1 real
card on file). Card holds have never run live (0 bookings yet). **Connect payouts were broken until
2026-10-06** — migration 0007 had never reached prod, so payout setup silently failed and minted
2 orphan connected accounts; fixed (0007 applied, `connect.ts` now throws on read errors instead of
re-creating accounts). Live key gated behind `STRIPE_LIVE_OK=true`.
Live webhook registered → `app.showuptickets.com/api/webhooks/payments` (Your account + Snapshot).
Live-mode Connect requires **both** `card_payments` + `stripe_transfers` capabilities (see
`services/connect.ts` + memory `stripe-setup.md`).

**Cron:** GitHub Actions `.github/workflows/cron.yml` (`*/10`) hits `/api/cron/run`; needs
`CRON_SECRET` repo secret (set) — verified running.

**Ticketmaster:** real tour-date import live; `TICKETMASTER_API_KEY` set in Railway (key valid).
Bulk import (`/label/shows/import`) dedupes by artist+date+venue.

**Demo data: FULLY GONE (2026-07-22).** The orphaned 2nd "Columbia Records" demo company
(18 artists/14 shows, no members) was deleted, then all 4 demo accounts
(`admin` + `creator.jay/mia/zoe@demo.showup.test`) and the 3 past-dated shows. Prod now has
exactly one company `f46d4a76…` (16 shows) and two users: `ben@50-50ventures.com` (label) +
`benshafner@gmail.com` (creator).

**⬜ Pre-creator-launch, still open:**
- **Paste the auth email templates** → `supabase/email-templates/` (see its README). New
  signups still get Supabase's default-styled confirm email until then.
- **4 shows are future-dated but their apply-by deadline already passed** (Pikeville 7/23,
  Cary 7/24, N. Charleston 7/25, Shenseea LA 7/29) → invisible in Discover. Bulk import sets
  the deadline 3 days pre-show, so near-term imports expire instantly. User chose not to extend.
- **Holds lowered to $10** on the 4 live $400 shows (2026-10-06, Ben's call "as a test"; audit
  action `opportunity.set_deposit`). New York stays $20. Bookings snapshot the amount at creation.
- Shenseea show has a `$2` creator payment (looks like a test value).

**Prod DB access:** The Supabase MCP reaches prod project `mpcjunweelepgcglolvx`
(org `xdhgsplrxsdvjvtwyoir`) — `execute_sql`/`apply_migration`. Prod has no
`supabase_migrations` table; migrations are applied by hand, so **check columns exist** rather
than trusting notes (0007 was marked "done" but wasn't).

**Local dev (restored 2026-10-06):** local Supabase stack via Colima (no Docker Desktop):
`colima start` → `supabase start -x realtime,edge-runtime,logflare,vector,imgproxy,supavisor`
→ `npm run seed` → `npm run dev`. `.env.local` points at `http://127.0.0.1:54321`. Studio at
`http://127.0.0.1:54323`. `supabase db reset` re-applies all migrations. Types:
`supabase gen types typescript --local --schema public` (then re-add the `__InternalSupabase` header).

## Spade Group roster import (2026-11-12, Ben)
- Imported 14 creators from `dashboard.spadegroup.io/roster/spade-signed-creators` (a CreatorCore page) with
  `npm run roster:import -- --agency "Spade Group" --url … --prod --skip pontiacmadeteetee,arieswilliams0`.
  Skipped Teetee + Aries because Spade had added them by hand (Teetee's handle there is `pontiacmadeteetee0`).
  Spade now has 19 creators.
- New script flags: `--skip h1,h2` and `--locations file.json` ({handle: {city, region, country}}, full
  state names like "Florida"), applied only when the page has no city.
- Cities set from research: Danielle Cohn (Orlando), Damaury Mikula (Tampa), DESS (New York), Josh Diggs
  (Iowa, state only), Avani (Los Angeles, via SQL since Spade added her by hand). The other 14 are
  waiting on Ben to ask Spade.

## Invites are first come, first served (2026-11-12, Ben)
- A label invite no longer holds a ticket. Labels can invite more creators than they have tickets
  (still needs 1 left); the ticket is taken when a creator accepts. Approving a creator's own
  request still holds the ticket as before.
- `bookings.holds_tickets` (migration **0032**): invites start false, flip true in `accept_booking_tx`
  (raises `sold_out` if full). `cancel_booking_tx` only gives tickets back when it held them;
  `booking_consistency` counts only holding bookings.
- When the last ticket goes, `closeInvitesIfFull` (bookings.ts) closes the open invites
  ("All tickets were claimed", request → expired) and notifies those creators.
- UI: invite bar / Creators page say "N tickets, first to accept" instead of blocking; accept page and
  agency Waiting on you show tickets left. Tests: `tests/integration/bookings.test.ts` "first come invites".
- **Prod: 0032 applied 2026-11-12** (Ben approved). Freed the 11 tickets held by 11 open invites on
  3 shows; `booking_consistency()` clean after.

## Team admins (2026-11-12, Ben)
- **Management teams** now work like label teams: owners/admins invite teammates by email as **admin or
  member** (Settings → Team & permissions), switch roles, remove people, cancel invites
  (`services/agency-team.ts`, actions in `manager/actions.ts`). Invites use `agency_invites` (hashed token,
  new `role` column, migration **0031**, applied to prod) and resolve at `/join/<token>` as kind
  `agency_team` → manager sign-up; `claimAgencyInvites` attaches them on first landing (`destinationFor`).
  Shared invite form: `components/team-invite-form.tsx` (labels use it too).
- **Owner dashboard:** each label/management person shows "Company · role" and a **Make admin / Make member**
  button (`setTeamRoleAction`, owner-only, audited).
- **While viewing as a label/manager**, Settings → Team works for the owner (even if the viewed person is a
  member): invite as admin/member, switch roles, remove, cancel invites. These go to `POST /api/owner/team`
  (a route handler, not a server action, so the proxy's view-as block still stops everything else; it checks
  the real login is a platform owner and records the owner as the actor). Client: `components/owner-team*.ts(x)`.
- Labels already had admin invites + Make admin for owners/admins.
- **View as a label can edit (2026-12-17, Ben):** viewing as a *label* user is "edit" mode, so the owner can
  run the label's tours/shows/requests/offers on their behalf (e.g. Black Box, artists@blackbox.la). Creators
  and managers stay read-only. The mode is signed into the cookie (`server/auth/view-as-token.ts`,
  `targetId.ownerId.exp.mode.sig`); the proxy and `getSessionUser` both refuse actions unless it's a valid
  "edit" token for a label. **Money stays off:** `refuseMoneyWhileViewing` in no-show capture, content
  approval (charges the label's card), payout retry, and the label card actions. Password change is refused
  while viewing. Audit rows get `metadata.viaOwner`. Banner says changes are saved. Browser flag cookie
  `showup_viewing` is `1` (read-only) or `edit`. Tests: `tests/view-as-token.test.ts`, `e2e/owner.spec.ts`.
- Prod: deleted empty creator account brendan@sparkhousegroup.com (Ben's request, audit-logged).
- Tests: `tests/integration/agency-team.test.ts`, `e2e/team-admins.spec.ts`.

## Posting flow (2026-11-11, Ben)
- **Content is opt-in:** a "Require content" checkbox (`src/app/label/shows/content-fields.tsx`) on the
  show form (own "Content" card), bulk import and pop-up; the fields stay visible, greyed out (disabled
  fieldset) until checked. Off = attend-only (payment 0, no deliverables);
  on needs a payment and at least one deliverable (`contentTerms()` in `label/actions.ts`).
- **Tour cards:** one "Add a date" button → `/label/shows/new?tour=` (`tour-show-form.tsx`): artist and
  tour locked, the artist's dates load on open minus ones already on the tour; pick one to fill the
  form (a dropdown of the dates), or "Import several" → bulk import with the tour + artist preselected and all dates selected
  (`/label/shows/import?tour=`). Old one-at-a-time import panel gone; date chips show no deposit.
  Artists without a Spotify link (added before Spotify search) are accepted (`artistSpotifyUrl` may be "").
- **Invites send in the background:** `queueOffers()` checks the batch, queues a `send_offers` job and the
  action runs it via `after()` (worker as fallback); the label can leave right away and gets an in-app
  notice ("Invited N creators", `inAppOnly`, no email). Show page "Pick creators": floating bar (count,
  Clear, Invite N), "Nearby" folded behind a chevron, neutral selected cards (also on the Creators tab).
- **Defaults:** $100 deposit, 3 tickets; application deadline = noon on the show date (bulk import:
  0 days before = 20:00 UTC on show day; pop-up "Apply by" = show date). The show form's deadline is
  entered in the browser's time zone and sent as ISO (hidden `applicationDeadline`); it used to be
  parsed as UTC on the server. The locked artist card on "Add a date" shows date · venue · city.
- **Manager "Waiting on you": copy / text icons on each creator row** with a personal invite text
  ("Hey Chloe! Wanted to invite you to see …"; one text per creator covering all their waiting invites:
  several nights of one run = "Pick whichever night works" list, different shows = sections;
  `formatInviteMessage(shows[], creator)` in `src/lib/show-brief.ts`, show data
  from `showBriefs()` in `services/offers.ts`): venue, date/doors/show, address, ticket method (+1 if they
  have 2 tickets), what to post and by when, notes; no money; plain characters so it's one normal SMS
  type. "Text" is an `sms:?&body=` link (opens Messages; no phone numbers stored, they pick the contact).
  Automatic SMS (Twilio) priced for Ben 2026-11-11 (~$20 setup, $3-11/mo, ~1-3c/text): not set up.
- **Spotify artist search accepts a pasted artist link or `spotify:artist:` URI** (`spotifyArtistId` in
  `src/lib/spotify-link.ts` → `getArtist(id)` in `providers/spotify`), for artists name search misses
  (e.g. VALÉ, 3iyja6ErhSJ4NplEsdlzyE).
- **Sentry is connected to Claude** (connector, org `show-up-ki`, project `javascript-nextjs`): "check
  Sentry" = list unresolved issues, fix, push, resolve with a note. 2026-11-12: all 5 open issues
  resolved. Noise filters: MusicBrainz/Wikipedia misses are `log.warn` (+1 retry on 503/429); the
  browser drops "unexpected response" while viewing as someone (`instrumentation-client.ts`); the server
  skips "Failed to find Server Action" on marketing routes and not-found URLs (bots) in `instrumentation.ts`.
  2026-12-15: sign-in crashed for a visitor using browser page translation (`removeChild` error);
  `SubmitButton` labels now sit in spans (`e2e/translated-page.spec.ts`). Keep conditional text in elements.
  2026-12-17: a label/manager/admin opening a `/creator` link crashed the page ("Creator account required");
  creator pages now use `requireCreatorPage` (`src/app/creator/require-creator.ts`), which redirects. Actions still throw.
- **Scheduled task `sentry-watch`** (Claude app, local, hourly 8am-11pm, Bypass permissions): checks
  unresolved Sentry issues from the last 24 h; fixes real bugs, runs all checks, pushes only when green,
  resolves the issue; never touches payments/migrations/prod data/secrets (reports those). Task file:
  `~/.claude/scheduled-tasks/sentry-watch/SKILL.md`. Runs only while the Claude app is open.
- Local dev on **port 3200** (`showup-dev-3200` in `.claude/launch.json`); port 3000 is Outreach HQ.

## Codex review #2 (2026-11-04)
Ran a read-only whole-codebase Codex audit (`codex-companion.mjs task --model gpt-6-sol --effort high`;
Ben's `~/.codex/config.toml` default `gpt-6.1-sol` is rejected on his ChatGPT login). 11 findings, all
checked against the code. **Fixed:** #5 venues matched/edited across labels (`findOrCreateVenue` now
scoped to `created_by_company`, ilike-escaped); #8 show could join another label's tour (tour must
match company + artist); #9 edits to canceled/completed shows (rejected before any write); #10 a date
change left a show stuck as `postponed` (stays `published`, `postponed_from` drives the creator badge;
`approve_request_tx` only opens `published`); #6 approvals/acceptance for past shows (app-level guards
in `approveRequest`, `acceptBooking`; accept also refuses canceled shows); #3 `cancelShow` ignored
failed booking cancels (now reported; running cancel again on a canceled show retries); #2 reject
during an in-flight approval charge (refused while `funding_status='charging'`; a lost race keeps the
charge as the booking's prepayment and audits `content.approve_superseded`); #11 lookup rate limits
(`lookup.search` 120/min, `lookup.tour_dates` 60/h per user, shared `ticketmaster.daily` 4,000).
Tests: `tests/integration/show-guards.test.ts`, `payout-destination.test.ts`, `tests/dates.test.ts`.
**Decided by Ben (2026-11-04), done the same day:** #4 a booking's content payment goes to the
agency whose card held its deposit (`bookings.hold_agency_id`), even after the creator leaves that
roster (`payoutDestinationFor(bookingId)` in `connect.ts`; that agency keeps manager booking-page
access); bookings without a hold agency still follow the creator's current roster. #7 "today" for
show dates is the **US day** = date in Hawaii (UTC-10), turning over at 3 am PT / 6 am ET:
`showToday()` / `isShowDay()` / `showDatePassed()` in `src/lib/dates.ts`, and `public.show_today()`
in migration **0030** (Discover, open cities, owner stats, "show is tomorrow" reminders). Tests and
e2e use the same US date (`todayISO()` in `e2e/helpers.ts`). `showIsOver` (32 h) unchanged.
**Left as is (Ben):** #1 location check-in trusts the phone's coordinates; accepted risk.

## Agency "Add creator" from TikTok + invites moved to Messages (2026-11-03, Ben)
- **Add creator** (manager Roster header): paste a TikTok link/@handle → `findRosterCandidate`
  (`services/agencies.ts`) looks them up via TikWM Pro `/user/info` (`lookupTikTokUser` in
  `providers/social-metrics/tikwm.ts`; short vm./vt. links resolved) → manager edits name, adds
  "City, ST" + genres → `addManagedCreator` makes a managed profile (placeholder email, photo copied
  to `avatars/managed/`, followers re-fetched server-side). **No email is ever sent.** Refuses: already
  on your roster / another agency's roster / has their own ShowUp login. TikWM key is only in Railway,
  so locally the preview says "Couldn't load their TikTok details" (name typed by hand).
- **Email roster invites removed** (`inviteCreator`, `/join/<token>` roster kind, its actions file).
  `agency_invites` table stays (0 open on prod). `/join/<token>` is now partner/team only.
- **"Waiting on you"** (label invites for the agency's creators) moved off Roster into
  **Messages → Requests** (`manager/messages/waiting-invites.tsx`): grouped by show, one card note at
  the top, Accept / Accept all N / Pass with confirm dialogs. Messages nav badge counts them; the
  offer digest notification links to `/manager/messages?tab=requests`.
- Tests: `tests/integration/roster.test.ts`, `e2e/roster-add.spec.ts`, `e2e/agency-offers.spec.ts`.
- **Accept window is 72h on prod** (Admin → Settings, `acceptance_window_hours`; was 24, too short
  for agencies). `acceptanceHours()` in `lib/holds.ts` caps it at the end of the show date (UTC) so
  nothing can be accepted after the show. (Ben then canceled that Casino Tour show, so those 6
  invites are canceled.)
- **Artist = Spotify search only** (tour + event create): `ArtistSelector` posts `artist*` fields;
  `artistFromSpotify()` (`services/catalog.ts`) reuses the label's artist (same Spotify link, or
  same name with no link) else creates it. e2e/CI set `EXTERNAL_LOOKUPS=fake` (artist search echoes
  the query, no enrichment, no Ticketmaster) so tests never call outside services.
- **Venue + city type-ahead** (show form + event form, `shows/venue-fields.tsx`, `components/suggest-input.tsx`):
  venues = this label's own (never other labels', secret addresses stay private) + Ticketmaster venue
  search; picking fills city/state/address. Cities = offline US list (`providers/places/us-cities.json`,
  GeoNames CC BY 4.0, rebuilt by `scripts/build-us-cities.ts`).
- **Pull tour dates = Spotify search** (`bulk-import-form.tsx`): picking the artist fetches dates. Spotify has
  no tour-date API, so dates come from Ticketmaster, matched to the exact artist via the Spotify link on
  their Ticketmaster page (keyword search fallback). Publishing creates the artist if new.
- **Decided lists** show "Canceled" (not "Approved") once the booking was canceled. "24 hours" copy now
  72 / the setting.
- **Photos:** `copyAvatarToStorage` rejects <2 KB placeholders (CreatorCore's black square).
  `railway run --service showup -- npm run photos:refresh` fills missing/blank managed-creator photos from
  TikTok (TikWM key only in Railway). Ran 2026-11-03: Owen, Tonito, Alex, sophiapinkxo fixed; lilothman +
  lockmurkshizz have TikTok's default blank avatar.
- **Show page:** one "Creators" list (request + its booking, one status each) replaced Requests +
  Bookings & attendance. The Casino Tour 2026 deleted on prod 2026-11-04 (audit-logged).
- **Deleting a tour/show:** live bookings block it; canceled never-accepted bookings are deleted with
  the show; canceled/over shows with hold or payment records are kept off the tour as one-offs
  (`sortShowsForDelete`). Test: `tests/integration/delete-tour.test.ts`.

## Ella Langley removed (2026-11-02, Ben)
Landing page (2026-11-03): hero is `public/hero-performer.jpg` (Josh Olalde on Unsplash, Unsplash
License, not a real roster artist); "artists like" name wall hidden (`SHOW_ARTIST_WALL`). The sample
card below it uses `public/sample-show.jpg` (Unsplash kvg5Gz8EDpY) and says "Artist name" (2026-11-04). Before that the
hero was `demo/baby-keem.jpg`; Ella card + name-wall entry removed. Prod data:
the demo "Ella Langely Tour" and its 14 dates deleted; Ben's 2 test shows (Oct 9 + Oct 13 LA, with
his canceled test bookings + test holds incl. the real $1) kept as canceled records off the tour, so
the Ella artist row stays. Local seed/e2e still use Ella Langley as demo data (local only).

## Unused-code cleanup (2026-10-28, Codex #11)
Found with `npx knip@5` (config: entries = scripts, tests, e2e, proxy). Removed: 8 unused shadcn UI
files (alert, avatar, dropdown-menu, popover, progress, switch, table, tooltip), the unused
browser Supabase client, `saveArtistAction`, `markThreadReadAction`, `rosterCreatorIds`,
`roleForInvite`, `react-hook-form` + `@hookform/resolvers`. Internal-only helpers/constants made
private. Knip false positives to ignore: `tailwindcss`, `tw-animate-css`, `shadcn` (imported from
globals.css), `tests/stubs/server-only.ts` (vitest alias). `/creator/requests` and `/label/team`
are deliberate redirects for old links. Dead DB functions `creator_counts_near`, `release_tickets`,
`shares_company_with` dropped (migration **0029**, applied to prod 2026-10-28).

## Cards saved with Stripe SetupIntents (2026-10-28, Codex #8) — LIVE
Migration **0028** (applied to prod 2026-10-28): `users.payment_customer_id` (stored Stripe customer; legacy ones
found by metadata once), `payment_methods.setup_intent_id`. Card form (`stripe-card-form.tsx`):
server `startCardSetup` → browser `stripe.confirmCardSetup` (Stripe shows the bank's 3DS check)
→ server `finishCardSetup` (checks the SetupIntent belongs to this person's customer, succeeded;
finishing twice saves once). Start/finish actions per owner: creator, agency (manager), label.
Old token path removed. Test-card hint only shows with a `pk_test_` key.
- Verified against Stripe TEST mode with `scripts/check-stripe-card-setup.ts` (plain card saved +
  off-session hold OK; another customer's setup refused; 3DS card not saved until confirmed).
  Run it with the CLI's test key: `STRIPE_SECRET_KEY=$(python3 -c "import tomllib;print(tomllib.load(open('$HOME/.config/stripe/config.toml','rb'))['default']['test_mode_api_key'])") npx tsx --conditions=react-server scripts/check-stripe-card-setup.ts`
  (`stripe config --list` shows MASKED keys; read the toml). CLI login renewed 2026-10-28 (90 days).
  The `.env.local` STRIPE_SECRET_KEY test key is expired (only matters for local Stripe-mode dev).
- Tests: `tests/integration/card-setup.test.ts` (mock provider; the mock "confirms" a setup when
  its state gets `status: succeeded` + `paymentMethodId`).

## Label Shows page + Creators city picker (2026-10-28)
- `/label/tours` ("Shows"): one-off shows now use the same card as tours (photo, artist · genre,
  date chip; Edit / Share / Delete). **Active / Past / All** tabs (`?view=`), default Active =
  dates today or later and not canceled/completed (drafts + postponed count). A tour shows only the
  dates in view ("2 upcoming of 4 shows"); a tour with no dates counts as active. Cards sort by
  next date (Past: latest first).
- `/label/creators` is a **master list of every creator** (`creator-directory.tsx`, migration
  **0027**: `creators_search(city_key, query, limit, offset)` + `creator_cities()`): city filter +
  search, tick many (picks survive filter changes), sticky invite bar = pick a show + optional
  message + "Invite N". "Select everyone in <show's city>" skips creators already invited to that
  show. Invites go through `sendOffers` (now up to 100, `message` posted in each invite's thread;
  agency creators' threads are their agency's). Card = shared `creator-check-card.tsx`.
  Speed: up to 1,000 creators load once (`creatorDirectoryAll`) and filter in the browser (no
  server trip; URL kept in sync); past that it falls back to server filtering. Creator photos skip
  Next's image optimizer (`unoptimized`). The invite panel floats at the bottom once someone is ticked.
- Gotcha: seed show dates are fixed 2026 dates, so most demo tours are now "Past"; tests that need
  a tour use `?view=all`.

## Labels pay for creator content (2026-10-23) — LIVE
Ben's rules: the label's card is charged a creator's content fee **plus card processing** when the
label approves the content; the creator is paid the full fee from that charge. Charge =
`labelChargeCents(fee)` in `lib/money.ts` (grossed up for 2.9% + 30¢: $50 → $51.81), stored as
`funding_amount_cents`. Migration **0026** (applied to prod 2026-10-23, before the code push):
`payment_methods.company_id` (label cards), funding columns on `creator_payment_records`
(`funding_status` unfunded → charging → charged / failed; charged + canceled → refunding → refunded;
`waived` = paid by ShowUp, set for everything approved before this), `claim_funding`, `claim_refund`,
and `claim_payout` now refuses unfunded records.
- `services/funding.ts`: `fundCreatorPayment` (ledger op `charge`, key `fund:<record>:attemptN`),
  `fundAndPayout` (label/admin retry, dispute paid to creator), `recoverFunding`, `refundFunding`,
  `recoverRefund`. Recovery sweep (`payment-recovery.ts`) settles stalled charges/refunds and refunds
  any charged record that got canceled, whatever canceled it.
- Providers: `charge` (Stripe off-session PaymentIntent, auto-capture, `transfer_group` = record id),
  `lookupCharge`, `refund`; payouts pass `source_transaction` = the label's charge, so they never
  depend on ShowUp's balance.
- `reviewContent`: on approve, charge first; a declined card or no card approves nothing (content
  stays "submitted", clear error). Label Payments page: "Card for creator payments" (owner/admin).
  Booking page shows which card approval charges, charge/refund lines. Admin payouts show funding.
- Tests: `tests/integration/funding.test.ts` (charge once + payout from charge, decline then fix,
  no card, double-click, unfunded payout refused, crash after/before charge, refund once).
  Seed: demo label card visa 4444.
- Known gaps: cards are saved without SetupIntents (Codex #8), so some banks may ask for
  authentication on the off-session charge (shows as a decline). Refunds don't return Stripe's fee
  (ShowUp absorbs it on the rare refund). Amex/international cards cost more than 2.9% + 30¢.

## Database-side lists + totals (2026-10-23, Codex #6) — LIVE
Migration **0025** (applied to prod 2026-10-23, before the code push; the pages call its functions):
generated `city_key` / `state_key` (venues) and `city_key` / `region_key` (creator_profiles) with
indexes, mirroring `cityKey` / `showStateKey` / `stateKey` (parity test keeps them in step); RPCs
`discover_shows`, `open_show_cities`, `creators_near`, `creator_counts_near`, `thread_summaries`,
`unread_message_count`, `company_payment_totals`, `agency_paid_cents`, `creator_paid_cents`,
`owner_stats`, `roster_page`, `agency_request_page`, `agency_badges`, `agency_payment_page`,
`agency_waiting_bookings` (all service-role only); sort indexes for the paged lists.
- Every list is a page with its true total: `lib/pagination.ts` (`pageOf`, `withPage`,
  `growingLimit`) + `components/pager.tsx`. Multi-list pages use their own page keys (`tp`, `pp`…).
- Discover / manager Shows (24 per page), label picker + Creators tab (60, "Load more creators"),
  inboxes (30 threads; requests 25), threads show the latest 100 messages + "Show earlier
  messages" (`?before=`), payments, roster (60, by audience), owner sign-ups, all admin lists.
- Totals (owner tiles, label spend, agency received, creator earned, unread badge) are SQL
  aggregates, no longer sums over the latest 100/200 rows. Agency lists join the roster in SQL
  instead of putting every roster id in the URL; `listRoster` chunks its id filters.
- Tests: `tests/integration/search.test.ts` (key parity incl. tabs/NBSP, 200 creators in/near a
  city, 31 shows in a city, 60 threads, 120 payments, 75-creator roster). Unit config now excludes
  `tests/integration` (CI's unit job had been red since a612ade for that reason only).

## Durable jobs: scheduler + worker (2026-10-23, Codex #5)
Migration **0024**: `schedule_due_jobs(limit)` (SQL selects genuinely due work, deterministic order,
skips already-enqueued keys so capped batches can't starve), `commit_city_alerts` (mark announced +
enqueue per-recipient emails in one txn), `job_queue_stats`, `heartbeats`, fairer `claim_jobs`
(round-robin across companies within each priority; fills the batch).
- `services/jobs.ts`: `runScheduler()` = schedule_due_jobs + per-minute `recover_payments` /
  `retry_webhooks` jobs + city-alert fan-out + heartbeat. `runScheduledJobs()` (/api/cron/run) =
  two scheduler passes + drain, 45 s budget; 500 only if scheduling itself fails.
- Worker: `npm run worker` (`scripts/worker.ts`, tsx `--conditions=react-server`): schedules every
  minute, drains in 10 s slices, SIGTERM-safe. **Live 2026-10-23** as Railway service `worker`
  (id 3f1bb737…, same repo, auto-deploys with web; start `npm run worker`, build command is a no-op
  echo, restart ALWAYS, 30 s drain, env copied from `showup` + `NODE_ENV=production`). If you add
  an env var to the web service, add it to `worker` too. The GitHub 10-min cron stays as a backup
  tick + health check.
- Per-item handlers (`src/server/jobs/handlers.ts`): place_auth, expire_hold, grace_cancel,
  expire_booking, auto_release, remind_*, no_show_decision, verify_content, geocode, setup_reminder,
  city_alert_email. Paced in-worker (email 550 ms, Nominatim 1.1 s, TikWM 250 ms). Job key = the
  notification's dedupe key.
- `/api/health` adds `jobs` stats; 503 on dead jobs, backlog > 30 min, or no scheduler tick in 30 min.
- Tests: `tests/integration/scheduler.test.ts` (250 due vs cap 100, overlapping schedulers, dead
  worker mid-batch).


Migration **0023**: `jobs` table (outbox + queue: dedupe_key unique, priority 0 money … 9 marketing,
per-company fairness in `claim_jobs`, leases, backoff via `fail_job`, `dead` after max_attempts) and
one-transaction functions: `create_request_tx`, `approve_request_tx`, `offer_request_tx`,
`accept_booking_tx`, `cancel_booking_tx` (used by cancel / expire / agency pass), plus
`booking_consistency()` (inventory drift, approvals without a booking → `/api/health` 503).
- TS builds notifications as outbox jobs (`src/server/jobs/outbox.ts`), passes them into the SQL
  function, then `runOutboxNow(keys)` right after commit; leftovers run via `drainJobs` (cron step 0c,
  later the worker). Handlers in `src/server/jobs/handlers.ts` are idempotent (notification
  `dedupe_key`; hold release is guarded). Inline `notify()` never throws; jobs pass `strict`.
- Cancel/expire/pass enqueue `release_holds` (priority 0) so a hold can't outlive its booking.
- Label invites now create a real request (thread + request_tickets) and approve it in one
  transaction; agencies get one digest per batch (`offer_digest` job, shared key per batch).
- Tests: `tests/integration/bookings.test.ts` (race for last ticket, rollback, crash after cancel,
  invites, job idempotency / backoff / dead / fairness / lease reclaim).


Migrations **0021** (in-flight enum values: `releasing`, `capturing`, payout `paying`) + **0022**
(`payment_operations` ledger, leases, `claim_authorization` / `claim_payout` / `claim_webhook_event`,
webhook status columns).
- Every provider call is a ledger row with its idempotency key stored BEFORE the call. Records go to
  an in-flight state with a 2-min lease and only become released/captured/paid after the provider
  confirms. `services/payment-recovery.ts` (cron step 0) settles anything whose lease expired: asks
  the provider (`lookupIntent` / `lookupTransfer`), else replays the same key (≤23 h). Canceled-while-
  placing holds are voided. Capture refuses before the show is over or after the hold expires.
- Per-attempt keys (`auth:<booking>:attemptN`, `release:<id>:N`, `capture:<id>:N`,
  `payout:<record>:attemptN`) so a retry after a confirmed failure doesn't replay a cached failure.
- Webhooks (`services/webhooks.ts`): stored → claimed → processed/failed; only 23505 = duplicate;
  failed/abandoned events retried (redelivery or cron step 0b); forward-only; never touch a record
  whose own operation still holds its lease; recover a lost intent id from metadata.
- Stripe client: 20 s timeout, 2 network retries. Mock provider got lookups too.
- Tests: `npm run test:integration` (`tests/integration/*`, real services vs local DB, crash
  checkpoints from `src/server/checkpoints.ts`): 18 tests, also in CI.
- Live Stripe webhook (checked 2026-10-22): www + app both reach the handler; events =
  amount_capturable_updated, canceled, payment_failed, transfer.created/updated. Optional adds:
  `payment_intent.succeeded`, Connect account events (v2 thin) for payout-status backstop.


Migration **0020**: the anon/authenticated roles (public API key + user JWT) can no longer INSERT/UPDATE/
DELETE any public table (the app writes only via the service role). Closed: creators editing their own
payout fields / verified flag / follower counts, and direct message inserts (skipped rate limits, spoofed
agency). Venues: users' API access reads only `id, city, state, country`; names/addresses/pins come from
`venueDetailsForCreator()` (`services/venues.ts`, hides secret locations until approved). Tests:
`e2e/data-access.spec.ts` (direct API attacks + real Label A / Label B fixtures).
⚠️ Deploy order: code first, then 0020 (older code read venue names with the user's access).
Rest of the Codex list (payments crash-safety, webhooks, transactional bookings, durable jobs,
pagination, SetupIntents, uploads, view-as writes, cleanup, load test): see "Next steps".


Ben's rules: agencies (managers) act for their creators; **labels never deal with an agency's creators
directly**; the agency's card covers the deposit holds; creator rates are NOT imported.
- **Managed profiles** (`users.managed_profile`, migration **0019**): creators with no login, run by the
  agency. Placeholder email `tt-<handle>@profiles.showup.invalid`; `deliver()` skips them (agency gets
  copies via `notify()`); excluded from setup reminders, city alerts and owner sign-ups.
- **Import:** `npm run roster:import -- --agency "Spark House" --url https://sparkhouse.creatorcore.co/roster/spark-house-group [--prod] [--dry-run]`
  scrapes the CreatorCore page (Playwright), copies TikTok photos to the `avatars` bucket
  (`managed/<id>`), saves city/region/country, tags, TikTok/IG/YT followers. Re-run = sync (matched by
  TikTok handle). CreatorCore data is live-edited (cities change), so re-run before big pushes.
- **Agency card:** `payment_methods.agency_id`; manager Payments → "Card for ticket holds". When the
  agency accepts (`acceptBooking({agency})`), `bookings.hold_agency_id` is set and the hold uses the
  agency card (`holdPaymentMethod()` in `services/payments.ts`). Agency can also **Pass**
  (`passOnBooking`, ticket back to label).
- **Label picks:** show page → "Pick creators" (`services/offers.ts`): creators in the show's city, then
  "Nearby" (same state, `lib/us-states.ts`), with photo, followers, tags, "via <agency>". Checked ones
  get an approved request (`show_requests.offered_at`) + booking awaiting acceptance; agencies get one
  batched email; independent creators are invited directly.
- **Manager Roster:** compact photo-first creator cards ("Waiting on you" now lives in Messages → Requests)
  (photo / @handle open their TikTok; name opens the ShowUp page). Same cards in the label picker.
- Tests: `tests/roster.test.ts`, `e2e/agency-offers.spec.ts`. Seed adds managed Rae Rivers (LA) +
  Kai Moreno (San Diego) and a Northside agency card (visa 1881).
- **LIVE 2026-10-22** (commit `612d4da`): 0019 applied; Jason Shields' separate login deleted (he's now
  a managed profile like the rest); all 63 Spark House creators imported and re-synced after Harold
  updated cities (62 with photos; Tonito has none on CreatorCore; 18 list no location).
  ⬜ Harold must add Spark House's card (Manager → Payments) before he can accept tickets.


Holds are merchant-initiated (off-session saved card), and **Visa keeps those only 4 days 18 h**
(others ~7 days). Holds were placed 5 days out, so Visa holds would have lapsed before the show.
Now (migration **0018**, applied to prod):
- Holds go on **2 days before the show** (`authorization_window_days` = 2; admin max 4).
- Each hold stores `expires_at` (Stripe `capture_before`, else 4d18h fallback, `lib/holds.ts`).
- Cron step 12: the morning after the show (`showIsOver`: 08:00 UTC next day) the label gets one
  "Did X make it?" email (`no_show_decision_due`) with hours left. Step 13: holds past expiry →
  status `expired`, **never charged** (Ben's rule). Stripe `payment_intent.*` webhooks now reconcile too.
- Postponed show: an already-placed hold is released and a new one scheduled for the new date.
- No-show buttons on the label booking page only appear once the show is over; they show hours left.
- ⬜ Confirm the live Stripe webhook includes `payment_intent.canceled` (backstop only; cron covers it).
- Gotcha: in client components, JSX text like `{name} hasn&apos;t` dropped the space after the
  expression; use a template string there.

Discover's "Paid only" switch was removed (creator + manager), per Ben.


Cron step 11 (`services/setup-reminders.ts`, timing in `lib/setup-reminders.ts`): creators who
haven't finished their profile (→ `/creator/onboarding`) or added a card (→ `/creator/payments`)
get a reminder 1 day and 4 days after sign-up (max 2, 3+ days apart, only accounts < 21 days
old). Includes "N shows open in <city>" when there are any. Notification type `setup_reminder`
= migration **0017**. Creator only (no manager copy). Tests: `tests/setup-reminders.test.ts`,
`e2e/setup-reminders.spec.ts`.
0017 applied to prod 2026-10-06.

## Label attendance tools + partner links in owner portal (2026-10-06)
- **One-tap attendance:** label show page "Bookings & attendance" → **Mark attended** per creator
  and **Mark everyone attended (N)** (from show day). Works without a creator check-in
  (`markAttended` inserts a `method='label'` submission, then `approveAttendance`). Also on the
  booking page when the creator hasn't checked in.
- **Auto-release (option):** `companies.auto_release_attendance` (default on, toggle in label
  Settings → Attendance). Cron step 10 approves photo check-ins unreviewed for 48 h and notifies the
  label. Migration **0016** (also adds 'label' to the attendance method check).
- **Owner portal → "Invite a label or management company":** pick type, optional company + email
  lock → link + ready-to-send message with Copy buttons; Revoke on open links
  (`createPartnerInvite` in `services/invites.ts`, same as `npm run invite`).

## Help / support (2026-10-06)
"Help" button in every portal header (`components/support-dialog.tsx`) → topic + message →
`services/support.ts` emails `BRAND.supportEmail` (ben@50-50ventures.com) with who/role/page,
Reply-To = the user (5 per hour per user). Signed-out: "Email support" mailto on sign-in pages
and "Support" in the marketing footer. Sentry email alerts confirmed working.

## Owner "View as" (2026-10-06)
On `/owner`, each signup has **View as** → the owner sees the app exactly as that user (their
portal + data), with an amber banner and **Stop viewing** (`/owner/stop-viewing`, a GET).
- Signed httpOnly cookie `showup_view_as` (`src/server/auth/view-as.ts`, HMAC with the service
  key, 1 h), honored only when the REAL session is a platform owner. `getSessionUser()` returns the
  viewed user (`viewedBy` set); `getRealSessionUser()` ignores it (owner guard, auth).
- **Read-only:** `proxy.ts` 403s every server action while the cookie exists; thread pages skip
  `markThreadRead` when `viewedBy`; `error.tsx` shows a "read-only" page (no Sentry report) using
  the browser-readable `showup_viewing` flag. `userDb()` → service client while viewing (pages
  filter by the viewed user's id); auth code uses `sessionClient()`.
- Audit: `owner.view_as_start` / `owner.view_as_stop`.

## Location check-in (2026-10-06)
On show day the creator taps **"I'm here"** (creator booking page); the browser sends its GPS fix,
the server compares it with the venue's pin (`lib/geo.ts`: within 350 m + up to 150 m of the phone's
accuracy; fixes vaguer than 1.5 km refused) and, on a match, inserts a `method='location'`
attendance submission and runs `approveAttendance` as `system` → hold released, label notified.
Photo check-in is the fallback (collapsed under "Can't use location?"). Venue pins come from
OpenStreetMap Nominatim (`providers/geocode/nominatim.ts`), cron step 9 (8 venues/tick, 1 req/s),
or on demand at check-in. `GEOCODER` env: defaults to `nominatim` in production, `off` in dev/CI.
Migration **0015** (venue lat/lng, attendance method/distance). `isShowDay` now uses the UTC date,
like the rest of the app.
**2026-11-13:** never used live yet (0 check-ins). Nominatim missed "The X, City, ST, US" names, so
7 of 32 venues had no pin. `venueGeocodeQueries` now retries without "The" and the country (64c80af).
Pinned the Fonda, Greek and Echoplex on prod. Still unpinned (photo check-in only): BankNH Pavilion,
Shrine Expo Hall, "Wynn" (Milwakee, typo), internal test venue. Fix by adding a street address.
Sentry is LIVE: `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` set on Railway 2026-10-06 (org show-up-ki).

## Owner dashboard (2026-10-06)
`/owner` (link "Owner" in the sidebar): signups with setup status, people/marketplace/money tiles,
card holds, requests, bookings by status, partner links (used by whom). Gate: `isPlatformOwner()` in
`src/server/auth/owner.ts` = ben@50-50ventures.com + benshafner@gmail.com (hard-coded), plus
`OWNER_EMAILS` env for local/CI only. e2e sign-ins reset the sign-in rate limit (helpers.ts).

## ✅ Live $1 hold test (2026-10-06)
Worked end to end: Stripe PI `requires_capture`, $1, $0 received. Released 2026-10-06 via
`cancelShow` (PI canceled, $0 charged); the test event is canceled.
The $400 test booking (d8a76740…) was canceled before its hold was placed. Test event
"ShowUp hold test (internal)" (show `1eaae5c1-f7e1-408f-82db-1c1ceac64ed6`, LA, Oct 9, $1 deposit,
1 ticket, apply by Oct 8 PT, city alert pre-stamped). Flow: request as benshafner@gmail.com →
approve as ben@50-50ventures.com → accept → hold placed within ~10 min (inside the 5-day window) →
check card → cancel the booking to release. Delete/cancel the test show afterwards.
Gotcha seen: `cancelBooking` once returned "cannot be canceled in its current state" on a transient
DB error (it swallows the update error); a retry worked.

## City alerts + tour deposits (2026-10-06)
- **New-show city alerts:** creators opt in (`creator_profiles.new_show_alerts`; checkbox on
  onboarding [pre-ticked] + Profile, one-click banner on Discover). Cron step 8
  (`services/show-alerts.ts`) claims newly published opportunities (`city_alerts_sent_at`), groups
  by city (`cityKey()` in `lib/cities.ts` handles "LA", "Los Angeles, CA"), sends one email per
  creator per batch, ~2/sec. Migration **0014** (stamps all existing opportunities as announced).
- **Tour-wide deposit:** Edit tour popup has "Deposit per ticket for every date" →
  `setTourDeposit()`. Per-date deposit: open the date → Edit. Tour cards show each date's deposit.

## Reliability tooling (2026-10-06)
- **Migrations are tracked.** Prod `supabase_migrations.schema_migrations` now has all of
  0001–0013 (0001–0006/0008/0009 backfilled). `npm run db:status [-- --prod]` lists what's
  missing. Apply a new file to prod with the Supabase MCP `apply_migration` named exactly like the
  file (e.g. `0014_x`) so it's recorded.
- **`/api/health`** → 200 when the DB answers and every repo migration is recorded, else 503.
  `cron.yml` curls it every 10 min, so a failed run = GitHub email (free uptime check). For SMS
  alerts, point UptimeRobot/Better Stack at it.
- **CI** (`.github/workflows/ci.yml`): every push to main runs typecheck/lint/unit, then the full
  e2e suite on a throwaway local Supabase in GitHub Actions. ⬜ First run not yet confirmed (GitHub
  API was unreachable from this machine on 2026-10-06). Watch Actions minutes if the repo is private.
- **Sentry** wired (`src/instrumentation*.ts`, `lib/report-error.ts`, `log.error` → Sentry) but
  inert until `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` are set on Railway (⬜ needs Ben's account).
- Chat: Enter sends, Shift+Enter = new line (touch keyboards keep Return = new line).

## Artist photos and banners (2026-12-17)
Spotify import stores the **largest** photo (640px; `thumbUrl` is only for search results). Banners use
`components/artist-photo-backdrop.tsx` (sharp square on the right over a blurred copy) because stretching
a 640px square full-width looks pixelated. Bios come only from a Wikipedia page about a musician
(`isMusicSummary`). Invite page (`/invite/show|tour/<id>`) shows the real show details.

## $0 deposit allowed (2026-12-17, Ben)
Labels can set **$0** (or $1–$2,000) per ticket (`validDepositCents` in `opportunities.ts`). A $0 booking:
creators accept with **no card** (`acceptBooking`), the empty hold record is closed as `canceled` without
calling the provider (`placeAuthorization`, Stripe refuses $0), attendance works as usual, and the label's
"Charge the hold" button is hidden. UI says "No deposit". Test: `tests/integration/no-deposit.test.ts`.
Changing a show's or tour's deposit also updates invites not yet accepted (`syncOpenInviteDeposits`); accepted bookings keep the hold they agreed to.

## Deposit per ticket (2026-10-06, user decision)
Ticket value + deposit % are gone from the UI. Labels set one **deposit per ticket ($)**; it's
stored as `stated_ticket_value_cents = deposit`, `deposit_percentage = 100`, so hold math and
bookings are unchanged. Older shows display `depositPerTicketCents(value, pct)` (`lib/money.ts`).
Validation: $0, or $1–$2,000 per ticket (`opportunities.ts`). Admin "deposit % templates" setting removed
from the UI (key still in `platform_settings`, unused). Terms page §4 reworded to match.

## Emails (2026-10-06)
New-request emails to labels carry show/date/tickets/creator city+audience+socials and the
creator's pitch (`EmailExtras` in `providers/email/template.ts`); chat emails carry the full message.
Resend key on Railway is valid and `showuptickets.com` is verified in that team.

## Private partner landing pages (2026-10-06)
A partner invite link (`/join/<token>`) is the landing page: pitch for labels or management + sign-up
on the page (`src/app/join/[token]/partner-landing.tsx`). Unindexed. Mint with `npm run invite`.

## Management companies + invite-only partners (built 2026-10-06)
New role **`manager`** with its own portal at `/manager` (Roster · Shows · Messages · Payments ·
Settings). Decisions (user's): label↔creator chats for a managed creator go to the **manager only**
(creator can't see them — enforced in RLS too); **either** creator or manager can request tickets;
content payouts go to the **agency's** Stripe account (`payee_agency_id` recorded). Creators under
management are "sub-accounts": own login to browse shows + add their card; accepting a booking
(card hold) stays with the creator.
- Tables (0012): `agencies`, `agency_members`, `agency_creators` (roster, 1 agency per creator),
  `agency_invites` (hashed tokens), `partner_invites`. Helpers `manages_creator()`,
  `is_managed_creator()`. Service: `services/agencies.ts`.
- Managers add creators from a TikTok link (managed profiles, no email; see 2026-11-03 section).
- `notify()` copies a managed creator's notifications to their agency (links mapped by
  `lib/manager-links.ts`); `deliver()` is the no-copy primitive.
- **Public sign-up is creator-only.** Labels/managers only via **private single-use links**:
  `npm run invite -- label|manager --org "Name" [--email x] [--days 7] --prod` (also `list`,
  `revoke <id>`). Prints `https://app.showuptickets.com/join/<token>`.
- **Security fix:** `handle_new_user` used to trust client signup metadata for role — anyone could
  self-assign `label` via the Supabase API. Now always `creator`; server promotes after a vetted
  invite. Role mirrored into `app_metadata` (trigger `sync_role_claim`) which the proxy reads.
- Label teammate invite emails now link to `/join/<token>` (was `/sign-up?role=label`).
- Demo (local seed): `manager@demo.showup.test` = Northside Talent (Ava + Nia on roster).
- **LIVE 2026-10-06:** 0011 + 0012 applied to prod, commit `4c86257` deployed, smoke-tested.
  Tests: 55 unit + 30 e2e green (`e2e/management.spec.ts` covers partner link → manager
  onboarding, manager request, label↔manager chat, managed creator locked out of chats).
- Not built (by design / later): manager accepting a booking for the creator (card-hold consent
  stays with the cardholder); agency teammate invites (Settings says "contact support");
  admin UI for agencies.

**✅ Email — LIVE (Resend):** password reset delivers end-to-end with the correct
`app.showuptickets.com` link. Two independent keys, both must come from the Resend **team
where `showuptickets.com` is verified** (team mismatch → `403 domain not verified`):
- **Supabase Auth → Custom SMTP** (host `smtp.resend.com`, port 465, user `resend`, pass = Resend
  key, sender `notifications@showuptickets.com`) → auth emails (reset/verify).
- **Railway `RESEND_API_KEY`** (+ `EMAIL_PROVIDER=resend`, `EMAIL_FROM`) → app notifications/invites.
  ⬜ Confirm this key is from the verified team + redeploy, or invites will 403.

Gotchas fixed: (1) Supabase **Site URL** must be `https://app.showuptickets.com` + **Redirect URLs**
must include `https://app.showuptickets.com/**` (wildcard) or Supabase drops the app's redirectTo.
(2) `auth/callback/route.ts` now builds redirects from `publicEnv.appUrl`, not `request.nextUrl.origin`
(Railway proxy origin = internal `localhost:8080`). (3) `otp_expired` on click = stale/old email or
link-prefetch by a mail scanner; if it recurs, disable Resend click/open tracking. Rotate the Resend
keys pasted in chat.

**✅ `0008_hide_venue.sql` is applied on prod** (verified 2026-10-06). As of that date prod has
16 published shows, 4 still upcoming, **3 open in creator Discover** (latest show 2026-10-31) —
add new dates before demoing to creators or Discover will go empty.

**Secret-location feature (Events):** event form has a "Venue / Address" field + "Hide exact
location until approved" checkbox → `shows.hide_venue_until_approved`. Creators see city-only
(venue/address stripped from the payload) on discover/show-detail/requests until their request is
`approved`; labels always see it. Events-only for now (not tour shows).

**Optional:** promote ben to `admin` (one-line SQL) for the admin dashboard; wire Sentry; wire the
v2 `account[requirements].updated` webhook backstop; harden the creator booking-dispute dialog
against the same mid-form close bug fixed on the tour create/edit dialogs.

## Stripe integration (this session)
CLI + MCP paired to **Show Up LLC** (`acct_1TqDXl2KxMbOZ5Hd`). See memory
`stripe-setup.md` for full details.
- **Phase 1 DONE — deposit holds validated in test mode.** `.env.local` re-aligned to
  Show Up LLC test keys (secret was empty + pk was a different account); `PAYMENT_PROVIDER=stripe`.
  authorize→release / authorize→capture all succeed on the real test account; every
  webhook returns 200 via `stripe listen`. Not verifiable headless: typing into the
  Stripe Elements card iframe (user does that once in a real browser).
- **Phase 2 MERGED to main — Connect creator payouts (Accounts v2).** migration 0007 +
  `services/connect.ts` (v2 recipient accounts + hosted onboarding) + `payout()` transfer +
  "Getting paid" card. Fully gated on `PAYMENT_PROVIDER=stripe`, so mock (prod today/dev/e2e)
  is unchanged. Validated in test mode up to the human KYC step (has a CAPTCHA; can't automate).
  **Before prod goes Stripe:** (a) migration 0007 — was NOT actually on prod (payout setup silently failed, leaving 2 orphan
  Stripe accounts); applied 2026-10-06 and linked benshafner@gmail.com → `acct_1Tvlqm2LBt5afwiz`;
  (b) complete one live onboarding + confirm a transfer; (c) wire the v2
  `account[requirements].updated` webhook backstop (return-URL sync covers the happy path).
- **Live-key safety rail** now gated behind `STRIPE_LIVE_OK=true` (`env.ts` + `stripe.ts`): test
  keys always work; an `sk_live_` key only starts with the flag set. See `docs/GO_LIVE.md`.
- ⚠️ `.env.local` is back on `PAYMENT_PROVIDER=mock` (safe for tests/seed).


## Small UX tweaks (latest)
- **Create dialog:** the "Pop-up show" tab is now **"Event"** (label only; the
  `popup` route/action/schema identifiers are unchanged). e2e updated.
- **Creator nav:** "Settings" → **"Profile"** (nav label, page title, metadata;
  route stays `/creator/settings`).
- **Discover city filter:** was built only from cities that had published shows.
  Added `src/lib/cities.ts` (`MAJOR_CITIES`) and unioned it with live-show cities
  in `creator/page.tsx`, so the dropdown always offers major markets. Edit that
  list to add/remove cities. (Venue/profile city fields are free-text, unchanged.)
- **Stripe deposit/hold is already built** (`providers/payment/stripe.ts`): manual-
  capture auth `authorize()` places a hold → `release()` cancels on confirmed
  attendance → `capture()` charges on no-show. Live-blocked on real keys (mock only;
  adapter refuses non-`sk_test_`). 7-day auth window caveat noted in that file.

## Requests merged into Messages (this session)
Both roles: the separate **Requests** and **Messages** nav items are now one
**Messages** tab. `/label/messages` and `/creator/messages` are outer `Tabs`
(**Requests | Chats**); the requests list moved in verbatim (label keeps its inner
Pending/Waitlist/Decided tabs). Deep-linkable via `?tab=requests|messages`. Old list
routes `/label/requests` + `/creator/requests` are now redirect stubs → the merged
page (creator forwards `submitted=1`). Detail route `/label/requests/[id]` kept
(breadcrumb repointed). Badges combined: label Messages badge = pendingRequests +
unreadMessages; creator = unreadMessages. Updated notification links + revalidatePaths
(`services/requests.ts`, `bookings.ts`, both `actions.ts`) and e2e assertions
(golden-path new URLs). typecheck + lint clean (0 errors). Verified both roles in-browser
at 1280px + 375px (tabs, redirects, `submitted` banner, no overflow).

## Mobile-friendly pass (previous session)
Audited the whole app at 375px. It was already ~90% responsive — the shared
`AppShell` has a sheet nav + collapsing sidebar, inputs are 16px (no iOS zoom),
detail pages collapse to one column, card grids stack. The **one real defect was
data tables**: 7 of them rendered at `min-w-[720–900px]` and scrolled horizontally
on phones, hiding the Status + **Actions** columns off-screen. Fixed all 7 with the
**desktop-table / mobile-card** pattern — the `overflow-x-auto` table wrapper is now
`hidden md:block`, plus a `md:hidden` stacked-card `<ul>` that surfaces every field
and action. Files: `label/shows`, `admin/{bookings,payments,shows,users,companies,audit-logs}/page.tsx`.
Verified in-browser at 375px (no horizontal overflow anywhere) and at 1280px (tables
unchanged). typecheck clean; lint 0 errors (only pre-existing warnings).
- Not changed: base control density (`h-8` buttons/inputs, ~32px). Usable on mobile
  but below the 44px tap-target ideal — bumping to `h-10 md:h-8` is a possible
  follow-up if the compact feel isn't wanted on phones.

## Current state
ShowUp is a marketplace where music labels offer free concert tickets to creators
in exchange for attendance + optional social content (the creator's card gets a
temporary hold, released on verified attendance; content earns a fixed payment).
All build phases are done and committed. The app runs end-to-end on demo data with
mock payments/email. Branding is an indify-style **red** theme, a flat ticket
**logo** (`src/components/logo.tsx`), no "test mode" banner. Tests: Vitest **39** unit
green; Playwright e2e covers golden path + admin dispute + permissions + password
reset + pop-up show. **Live on Railway** (see Deploy status).

## Production-readiness pass — in progress (this session)
Working the pass in order: security → integrations → resilience.
- **Security audit: PASS.** Reviewed RLS (all 30 tables, policies correct not just
  present), service-role isolation (`server-only`), every server action guards on
  line 1, cross-company IDOR closed (`company_id` server-derived + `.eq`-scoped),
  all 6 rate limits enforced (service layer), webhook sig+dedupe, clean env split.
  Supabase advisors: 3 WARN + 3 INFO, all consciously accepted in migration `0004`.
  No real vulns found. Optional nit: add `import "server-only"` to `src/lib/env.ts`.
- **Integrations: code-complete, blocked on external setup.** Stripe (207-line
  adapter) + Resend adapters are done and env-selected. Going live needs live keys,
  Stripe Connect KYC, and removing the `sk_test_` rail — none are code. Written up
  step-by-step in **`docs/GO_LIVE.md`**. One real code gap flagged there: the
  add-card form takes raw PAN server-side (PCI) → needs Stripe Elements before live.
- **Resilience: DONE.** New `src/server/log.ts` (structured JSON logs) +
  `src/server/action-error.ts` (`toActionError`: expected errors pass through,
  unexpected are logged server-side + shown a generic message — previously the raw
  `Error.message` leaked to users and nothing was logged). All 3 action files use it.
  `jobs.ts` cron runner now isolates each step (one failure logs + continues, adds
  `errors` count) — matters because step 2 places card holds. Cron + webhook routes
  wrapped in try/catch + logging. Added `src/app/global-error.tsx` (root-layout
  boundary; `error.tsx`'s component renamed `RouteError`). Test:
  `tests/action-error.test.ts` locks the no-leak/does-log contract.
- **Gotcha caught by e2e:** a `"use server"` file may only export async functions.
  Re-exporting a *type* (`export type { ActionState }`) breaks Next's server-action
  bundler at build time (typecheck/lint/unit all pass — only e2e/build catches it).
  Fixed by declaring `export type ActionState = …` inline in each action file.

Demo label is **Columbia Records** (owner **Ben Shafner**) with a 16-artist roster.
Two headliners carry real 2026 tours: **Baby Keem** (Ca$ino Tour) and **Ella
Langley** (Dandelion Tour), with photos on cards.

## Label IA is Tours-first (recent change)
- **Nav (2026-10-22):** `Shows · Creators · Messages · Payments · Settings`. "Shows" is the tour view
  (`/label/tours`, also lights up on `/label/shows/*`) with one-off events listed under the tours;
  `/label/shows` redirects there. Share/Delete moved onto the show page. **Creators**
  (`/label/creators`): city chips (most creators first) → pick one of your upcoming shows there → check
  creators → invite (reuses `PickCreators` + `services/offers.ts`).
  The **Dashboard** was removed — `/label` now redirects to `/label/tours` (the
  landing), carrying the post-onboarding `?welcome` banner onto the Tours page.
  **Team** was merged into **Settings** (`/label/settings` shows Company profile +
  Team & permissions + Invite); `/label/team` redirects to it. `homeHref=/label/tours`.
- The **Artists** nav item/page were removed. **Tours** is the artist-forward
  catalog: each tour card shows its artist (photo + name + genre), dates, and shows.
- **Artist create/edit** lives in the tabbed **Create** dialog and the per-tour
  merged **Edit** popup (`tours/tour-edit-dialog.tsx` = artist + tour in one save)
  — the old separate "Edit artist"/"Edit tour" buttons and `artist-form.tsx` were
  **removed**. See "Label create / manage flows" below.
- Create a show via a tour's **"Add a date"** (`/label/shows/new?tour=<id>` prefills
  artist+tour), the **Create → Pop-up** tab (standalone), or the Shows list. Artists
  only surface once they have a tour/show (discovery only shows published ones).

## Label create / manage flows (this session)
- **Create dialog** (`tours/create-dialog.tsx`): the tours-page "Create" button opens
  a tabbed dialog — **Tour** (`TourCreateForm`) or **Pop-up show** (`PopupShowForm`,
  a standalone tour-less show published instantly via `createPopupShowAction`). Shared
  existing/new-artist picker extracted to `tours/artist-selector.tsx`.
- **Delete**: `deleteTour`/`deleteShow` (`catalog.ts`, admin-only actions) — hard
  delete, but **refuse when a show has bookings** (also FK-restricted at the DB).
  `DeleteTourButton` on tour cards, `DeleteShowButton` on the shows table.
- **Shareable invite pages**: public `/invite/[kind]/[id]` (kind = tour|show), no
  login — artist hero, dates, "Apply for free tickets" CTA, "How ShowUp works". Only
  renders when a published opportunity exists. `ShareButton` (copy/native-share) on
  tour cards + show rows. Apply CTA → `/sign-up?role=creator&next=/creator/shows/<id>`.
- **Auth `next`**: `signIn`/`signUp` now honor a safe `next` form field (forwarded by
  the sign-in/up pages), so invite → sign-up lands on the event.
- e2e: `e2e/popup-show.spec.ts` (pop-up publish). Delete/invite dialogs verified via
  typecheck + the public invite page rendered in-browser; AlertDialog confirms open
  in a real browser (harness can't drive Radix dialogs).

## Spotify artist picker (built this session)
Adding an artist can auto-fill from Spotify instead of manual entry:
- `SpotifyArtistPicker` (`src/app/label/tours/spotify-artist-picker.tsx`) — debounced
  type-ahead calling `searchSpotifyArtistsAction`. On select it fills name + genre +
  Spotify URL + photo, then **enriches bio + Instagram** (Spotify has neither) via
  `enrichArtistAction` → `src/server/providers/artist-enrich/` (bio = Wikipedia
  summary, Instagram = MusicBrainz URL relations; best-effort, keyless).
- On save, `upsertArtist` (`catalog.ts`) fetches the photo and **stores it in our
  `artist-images` bucket** (via `fetchRemoteImage` + `uploadFile`), so we own the
  asset — not a hot-link. Fields stay editable; manual entry + file upload remain.
- Lives in the shared `tours/artist-selector.tsx` (used by the Create dialog + the
  merged Edit popup). Provider: `src/server/providers/spotify/` (Client Credentials
  flow, token cached ~1h); `spotifyConfigured()` gates it.
- **Needs creds:** `SPOTIFY_CLIENT_ID` + `SPOTIFY_CLIENT_SECRET` (free app at
  developer.spotify.com/dashboard). Unset → picker returns nothing, manual entry works
  (verified). Real search + photo-pull needs the keys → verify once added.

## Branding & link previews (this session)
- **Favicon:** `src/app/icon.svg` (the red ticket mark on a dark tile). The default
  Next.js `favicon.ico` was removed. Browsers cache favicons hard → hard-refresh.
- **Link-preview / Open Graph card:** `src/app/opengraph-image.tsx` (generated via
  `next/og` — ticket + tagline on the brand background) shows when the site link is
  shared (Messenger/iMessage/Slack/etc.). `layout.tsx` sets `metadataBase` (from
  `NEXT_PUBLIC_APP_URL` — must be the real domain for the image URL to resolve) +
  openGraph/twitter fields.
- **Tried + reverted:** a full-width artist-photo *banner* on the tour cards — the
  user preferred the original side-strip layout, so it was reverted (commit history).

## Tour-date import
`/label/shows/new` has an **Import a tour date** panel: pick an artist → fetch →
click a date to prefill venue/city/date. Provider chain in
`src/server/providers/events/` (Bandsintown → Ticketmaster → offline **demo**).
Set `BANDSINTOWN_APP_ID` or `TICKETMASTER_API_KEY` for live data; otherwise the demo
provider returns the real dates for the two demo artists.

## Deploy status
- **LIVE on Railway:** https://showup-production-05d8.up.railway.app (homepage +
  sign-in render; Supabase-backed artist images load, so the prod DB is connected).
  Host is Railway (not Vercel — `vercel.json` removed); redeploys on push to `main`.
- **Port gotcha (resolved):** Railway injects `PORT=8080` and `next start` binds to
  it — the generated domain must route to **8080**, not the Next.js default 3000
  (that caused the initial 502). Match the domain port to whatever the runtime log
  shows (`Local: http://localhost:8080`).
- Cron should run as a **second Railway service** (`npm run cron`, `*/10 * * * *`).
- **Two Supabase projects:** dev `mvtmomgepsgrqptsfqak` (`.env.local`, paid org);
  **production `Show Up` `mpcjunweelepgcglolvx`** in a **free** org — fully migrated,
  seeded, artist photos uploaded, email auto-confirm on. Its keys are in
  **`.env.production.local`** (gitignored).
- Remaining (user): confirm the web service is up, set `NEXT_PUBLIC_APP_URL` to the
  Railway domain + redeploy, add that domain **and** `/auth/callback` to the prod
  Supabase Auth → URL config, and add the cron service. Full steps in
  `docs/DEPLOYMENT.md`.

## Auth email flows (built this session)
Both password reset and email verification, styled to match the auth pages. Shared
piece: **`/auth/callback`** (`src/app/auth/callback/route.ts`) exchanges the PKCE
`code` for a session, then routes on — honoring an explicit `next` (reset →
`/update-password`) or, when none is given (signup confirmation), computing the
role-appropriate landing via **`src/server/auth/destination.ts`** (`destinationFor`,
extracted from the auth actions so both callers share it). On failure →
`/forgot-password?error=expired` + structured log.

- **Password reset:** `/forgot-password` → `requestPasswordReset` emails a link
  (rate-limited `auth.reset`, neutral "if an account exists" — no enumeration).
  `/update-password` requires the recovery session; `updatePassword` sets it.
  "Forgot password?" link added to sign-in.
- **Email verification:** `signUp` now passes `emailRedirectTo=…/auth/callback` and,
  when Supabase returns no session (i.e. confirmation required), returns a `pending`
  state → sign-up form shows a "check your email" panel instead of an error. With
  dev's `mailer_autoconfirm` **on**, signup still returns a session and routes
  straight to onboarding (verified), so this is a no-op until the flag is turned off.
- ⚠️ **Prod config:** `${NEXT_PUBLIC_APP_URL}/auth/callback` must be in the Supabase
  project's **Auth → URL Configuration → Redirect URLs**, and to *require* email
  verification turn **off** `mailer_autoconfirm` on the prod project.
- e2e: `e2e/password-reset.spec.ts` (link, neutral confirmation, both expiry guards).
  Full email→link happy paths need a live inbox → verify manually.

## Stripe Elements / PCI-safe cards (built this session)
The add-card form no longer has to send a raw PAN to the server:
- New `src/app/creator/payments/stripe-card-form.tsx` — Stripe Elements. Card is
  tokenized in the browser (`stripe.createPaymentMethod`) → only a `pm_…` id
  reaches the server. Loads Stripe.js from the publishable key.
- Provider interface gained `attachPaymentMethodToken(userId, pm_id)`
  (`types.ts`); implemented in `stripe.ts` (attaches the PM to the customer) and
  a simulated version in `mock.ts`. Service: `attachPaymentMethodByToken` +
  shared `recordPaymentMethod` (`payments.ts`). Action: `addPaymentMethodToken`.
- **Gating:** the payments page renders Elements only when
  `PAYMENT_PROVIDER=stripe` **and** `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is set;
  otherwise the existing raw/mock form (so dev + e2e stay on mock, unchanged).
- Env: added `publicEnv.stripePublishableKey` + `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
  in `.env.example`. Client SDK: `@stripe/stripe-js`, `@stripe/react-stripe-js`.
- Verified: renders in stripe mode, Stripe.js loads with a real `pk_test_` key,
  gating correct, e2e mock path intact. **Not fully verified:** the card input
  field + real tokenize→attach needs a real browser + a live `sk_test_` secret →
  user to confirm. (The card-input iframe didn't paint in the headless preview.)
- **To activate:** set `PAYMENT_PROVIDER=stripe`, `STRIPE_SECRET_KEY=sk_test_…`,
  `STRIPE_WEBHOOK_SECRET=whsec_…`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_…`.
  (User pasted a `sk_test_` secret in chat once — it was treated as burned and
  never written to disk; rotate it in the Stripe dashboard.)

## Next steps

**Codex audit follow-ups.** Done: #1 DB permissions (0020), #9 upload limit, #2 payments crash-safety
+ #3 webhooks (0021/0022), #4 transactional bookings (0023), #5 durable jobs + worker (0024),
#6 pagination/aggregates (0025, live). Remaining, in order:
1. **Staging load test** (#12) before claiming capacity: 10k creators, 500 labels, 100k bookings,
   1M messages, 100–500 concurrent sessions, p95 < 500 ms reads. Needs a staging DB + app (costs
   money: ask Ben first). Watch `unread_message_count` (scans a label's messages on every page).
2. **SetupIntents for saving cards** (#8) + persisted Stripe customer IDs.
3. **View as = no writes** (#10): `expireIfOverdue()` runs on page render; payment pages persist
   Stripe status on GET. Atomic rate limiter. Remote image fetch limits (#9 rest).
4. Then, separately: unused-code cleanup (#11), measured perf (#7).
✅ **Decided 2026-10-23 (Ben): labels fund content payouts through Stripe, charged when the content is
approved**, label also pays card processing. Live (see "Labels pay for creator content").

**Management (2026-10-06):** (1) mint a real partner link (`npm run invite -- manager --org … --prod`)
and walk a real agency through onboarding + Stripe payout setup (KYC can't be automated);
(2) decide if managers need teammate invites; (3) seed show dates are hard-coded 2026 dates, so
local Discover is nearly empty — make them relative to "today" if local demos matter.

**Content verification + view tracking — SHIPPED 2026-10-06.** The backlog's
"highest-leverage product bet" is implemented locally (typecheck ✓ lint ✓ 52/52 unit tests ✓
`next build` ✓), porting the battle-tested TikWM lookup from the Soundwave bot. What exists:
- `supabase/migrations/0010_content_verification.sql` — `content_verification_status` enum +
  `verification_status/platform/view_count/like_count/last_checked_at` on `content_submissions`
  (+ partial index). Applied to prod 2026-10-06.
- `src/server/providers/social-metrics/` — TikWM provider: per-video `?url=` → Pro
  `/user/posts` profile-feed fallback; feed = the arbiter of gone-vs-unknown (only a
  CONFIRMED-gone post is flagged; outages hold). Pure logic in `tiktok-logic.ts`, unit-tested.
- `src/server/services/content-verification.ts` — batch checker (25/tick, 6h recheck cooldown),
  wired as step 7 in `jobs.ts`; a post seen live HOLDS its badge through inconclusive lookups.
- UI: views + live/removed badge on `/label/content` and the booking detail content card.
Live: migration 0010 applied, `TIKWM_API_KEY` set on Railway (copied from Soundwave's
`TIKTOK_API_KEY` — same Pro key). ⬜ Verify: submit a TikTok link, watch the next cron tick fill views.

Production-readiness pass — remaining (security, resilience, auth email, Stripe Elements done):
1. Add **error tracking** (Sentry) + basic analytics. `src/server/log.ts` is the
   natural hook point — pipe its `error` level to Sentry.
2. **Gate/remove demo accounts** (`*@demo.showup.test`) before real users.
3. Finish the Railway deploy (env vars + domain + Supabase URL config + cron service) — last mile to go live.
4. When ready for real money/email, follow **`docs/GO_LIVE.md`** end to end
   (Stripe Connect KYC + live keys are still required for payouts / real charges).
5. Optional: add a Bandsintown/Ticketmaster key for live tour-date imports.

### Improvement backlog (discussed, not chosen yet)
- ~~**Content verification + view tracking**~~ — **built 2026-08-13**, see top of Next steps
  (ship checklist). Follow-ups that remain backlog: IG/YouTube support, campaign-level ROI rollup.
- **Real attendance** — QR / geofenced check-in instead of manual photo approval (the
  attendance module is structured for pluggable verification).
- **Live Stripe** (test mode) — manual-capture holds + Connect payouts.
- **Verified social metrics**, **realtime** messaging/notifications, label **ROI dashboard**.

## Key decisions
- Content payouts: label's saved card is charged via Stripe when the content is approved, and the
  label also pays the card processing fee (Ben, 2026-10-23).
- Branding centralized in `src/lib/brand.ts`.
- Payments + email use provider abstractions; defaults are mock/console. Stripe
  adapter refuses non-`sk_test_` keys.
- Free prod DB pauses after ~7 days idle → "Restore" in the Supabase dashboard.
- **Modified Next.js (v16)** — read `node_modules/next/dist/docs/` before Next code (AGENTS.md).

## Gotchas / setup
- **CI pins Supabase CLI 2.122.1** (last 2.x, what CI ran before v3; `.github/workflows/ci.yml`).
  v3.0.0 (2026-11-03) rejects our `[inbucket]` config (wants `[local_smtp]`); migrate config.toml
  before unpinning. Pinning the older 2.90.0 caused "invalid response from the upstream server" e2e
  failures. If one still shows up: `gh run rerun <id> --failed`.
- Run `npm run dev` · seed `npm run seed` (targets `.env.local` dev DB) · cron `npm run cron`.
- Tests: `npm test` · `npm run test:integration` (local Supabase + seed) · `npm run test:e2e` ·
  `npm run typecheck` · `npm run lint`.
- **Push didn't auto-deploy (2026-10-28).** If `/api/health` still shows the old `commit` ~20 min
  after a push, deploy the latest commit on BOTH services (web `showup` 9b53d062…, `worker`
  3f1bb737…, env 7576ef41…): `railway api 'mutation($sid: String!, $eid: String!) {
  serviceInstanceDeploy(serviceId: $sid, environmentId: $eid, latestCommit: true) }' --raw-var
  sid=<service id> --raw-var eid=<env id>`.
- **CI e2e failing en masse** (404s on API routes, many unrelated tests) after "Data limit exceeded"
  pulling Supabase images = runner flake (2026-10-28). `gh run rerun <id> --failed` passed.
- Applying a migration with the Supabase MCP: name it with its number (`0025_search_and_aggregates`),
  or `/api/health` reports it missing (fixed by renaming the row in `supabase_migrations.schema_migrations`).
- Types: `supabase gen types typescript --local --schema public`, then re-add the
  `__InternalSupabase` header (the npx CLI prints a different, unformatted layout).
- After `supabase db reset`, Kong can keep stale upstreams (502s / seed "createUser: {}"):
  `docker restart supabase_kong_showup supabase_rest_showup`.
- **Next 16 holds a per-project dev lock** — stop the preview server before
  `npm run test:e2e` (it starts its own dev server), or it fails with "Another next
  dev server is already running."
- Preview server pinned to port 3000 in `.claude/launch.json` (mock webhooks self-post there).
- **`.env.local` drives dev AND e2e.** The seed + e2e assume `PAYMENT_PROVIDER=mock`.
  If you set it to `stripe` for sandbox testing, switch it back to `mock` before
  `npm run test:e2e` (or the tests will hit real Stripe and fail).
- **e2e golden-path is flaky under full-suite load** — the serial chain occasionally
  times out on a different step each run (file upload / streamed revalidation). It
  passes 9/9 when re-run alone (`npx playwright test golden-path`). Consider adding
  `retries: 1` to `playwright.config` to absorb it. Not a product bug.
