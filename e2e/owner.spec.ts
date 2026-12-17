import { test, expect } from "@playwright/test";
import { ACCOUNTS, daysFromToday, signIn, signOut } from "./helpers";

/**
 * The owner dashboard is private: only the platform owner's accounts (set via
 * OWNER_EMAILS in dev/CI, hard-coded in production) can open it.
 */
test("the owner sees the dashboard from their own portal", async ({ page }) => {
  await signIn(page, ACCOUNTS.labelOwner);
  await page.getByRole("link", { name: "Owner" }).first().click();
  await expect(page).toHaveURL(/\/owner$/);
  await expect(page.getByRole("heading", { name: "Owner dashboard" })).toBeVisible();
  await expect(page.getByText("Total accounts")).toBeVisible();
  await expect(page.getByText("Dana Whitfield")).toBeVisible(); // a recent signup (manager)
});

test("nobody else can open the owner dashboard", async ({ page }) => {
  await page.goto("/owner");
  await expect(page).toHaveURL(/\/sign-in/);

  await signIn(page, ACCOUNTS.jay);
  await expect(page.getByRole("link", { name: "Owner" })).toHaveCount(0);
  await page.goto("/owner");
  await expect(page).not.toHaveURL(/\/owner/);
  await page.goto("/creator");
  await signOut(page);

  await signIn(page, ACCOUNTS.labelMember);
  await page.goto("/owner");
  await expect(page).not.toHaveURL(/\/owner/);
});

test("the owner can view the app as a creator, read-only", async ({ page }) => {
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const { data: nia } = await db.from("users").select("id").eq("email", ACCOUNTS.nia).single();
  await db.from("creator_profiles").update({ new_show_alerts: false }).eq("user_id", nia!.id);

  await signIn(page, ACCOUNTS.labelOwner);
  await page.goto("/owner");
  await page.getByRole("button", { name: "View as Nia Brooks" }).click();

  // Nia's own Discover page, with the read-only banner.
  await expect(page).toHaveURL(/\/creator/);
  await expect(page.getByText("Viewing as Nia Brooks (creator)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Discover shows" })).toBeVisible();

  // Trying to change her settings is refused; nothing changes.
  await page.getByRole("button", { name: "Turn on alerts" }).click();
  await page.waitForTimeout(1500);
  const { data: profile } = await db.from("creator_profiles").select("new_show_alerts").eq("user_id", nia!.id).single();
  expect(profile?.new_show_alerts).toBe(false);

  // Leaving puts the owner back on their dashboard, as themselves.
  await page.goto("/owner/stop-viewing");
  await expect(page).toHaveURL(/\/owner$/);
  await expect(page.getByText("Viewing as Nia Brooks")).toHaveCount(0);
  await page.goto("/label/tours");
  await expect(page).toHaveURL(/\/label\/tours/);
});

test("viewing as a label, the owner can make changes but not move money", async ({ page }) => {
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const { data: marcus } = await db.from("users").select("id").eq("email", ACCOUNTS.labelMember).single();
  const { data: owner } = await db.from("users").select("id").eq("email", ACCOUNTS.labelOwner).single();
  // An admin can see the label's card form, so the money check is what stops it.
  await db.from("company_members").update({ role: "admin" }).eq("user_id", marcus!.id);
  const started = new Date().toISOString();
  const venue = `View As Hall ${Date.now().toString(36)}`;

  try {
    await signIn(page, ACCOUNTS.labelOwner);
    await page.goto("/owner");
    await page.getByRole("button", { name: "View as Marcus Reid" }).click();
    await expect(page.getByText("Your changes are saved to their account")).toBeVisible();

    // Publish an event for the label, artist picked from the Spotify search.
    await page.goto("/label/tours");
    await page.getByRole("button", { name: "Create" }).first().click();
    await page.getByRole("tab", { name: "Event" }).click();
    await page.getByLabel("Search Spotify for an artist").fill("Baby Keem");
    await page.getByRole("button", { name: "Baby Keem", exact: true }).click();
    await page.getByLabel("Venue / Address").fill(venue);
    await page.getByLabel("City", { exact: true }).fill("Los Angeles");
    await page.getByLabel("Show date").fill(daysFromToday(90));
    await page.getByLabel("Apply by").fill(daysFromToday(88));
    await page.getByLabel("Deposit per ticket (USD)").fill("0"); // no deposit is allowed
    await page.getByRole("button", { name: "Publish event" }).click();
    await expect(page).toHaveURL(/\/label\/shows\/[0-9a-f-]+\?saved=1/);
    const showId = page.url().match(/shows\/([0-9a-f-]+)/)![1];
    const { data: opp } = await db.from("show_opportunities").select("stated_ticket_value_cents").eq("show_id", showId).single();
    expect(opp!.stated_ticket_value_cents).toBe(0);

    // The audit trail says the owner made the change.
    const { data: logs } = await db
      .from("audit_logs")
      .select("action, actor_id, metadata")
      .gte("created_at", started)
      .eq("actor_id", marcus!.id);
    expect(logs?.some((l) => (l.metadata as { viaOwner?: string })?.viaOwner === owner!.id)).toBe(true);

    // Anything that moves money is refused, like adding the label's card.
    await page.goto("/label/payments");
    await page.getByRole("button", { name: /Add a card|Replace card/ }).click();
    await page.getByLabel("Card number").fill("4242 4242 4242 4242");
    await page.getByLabel("Exp. month").fill("12");
    await page.getByLabel("Exp. year").fill("2030");
    await page.getByLabel("CVC").fill("123");
    await page.getByRole("button", { name: "Verify & save" }).click();
    await expect(page.getByText("View as can't move money")).toBeVisible();

    await page.goto("/owner/stop-viewing");
    await expect(page).toHaveURL(/\/owner$/);
  } finally {
    await db.from("company_members").update({ role: "member" }).eq("user_id", marcus!.id);
  }
});

test("anyone signed in can message support from the Help button", async ({ page }) => {
  await signIn(page, ACCOUNTS.jay);
  await page.getByRole("button", { name: "Get help" }).click();
  await page.getByLabel("Card, hold or payment").check();
  await page.getByLabel("What's happening?").fill("E2E: my hold still shows after the show.");
  await page.getByRole("button", { name: "Send to support" }).click();
  await expect(page.getByText(/Thanks, we got it\. We'll reply to creator\.jay@demo\.showup\.test/)).toBeVisible();
});

test("the owner makes a private sign-up link, copies it, and can revoke it", async ({ page, browser }) => {
  await signIn(page, ACCOUNTS.labelOwner);
  await page.goto("/owner");
  await page.getByLabel("Management company").check();
  await page.getByLabel("Their company (optional)").fill("E2E Agency");
  await page.getByRole("button", { name: "Create sign-up link" }).click();

  const link = await page.getByLabel("Sign-up link").inputValue();
  expect(link).toMatch(/\/join\/[A-Za-z0-9_-]+$/);
  await expect(page.getByLabel("Or send this message:")).toHaveValue(new RegExp(link.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")));

  // A signed-out visitor sees the management landing page.
  const visitor = await browser.newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: /Get your roster into shows/ })).toBeVisible();
  await expect(visitor.getByText("Private invite · E2E Agency")).toBeVisible();

  // Revoked links stop working.
  await page.reload();
  await page.getByRole("button", { name: "Revoke" }).first().click();
  await expect(page.getByRole("button", { name: "Revoke" })).toHaveCount(0);
  await visitor.goto(link);
  await expect(visitor.getByText("This invite link doesn't work")).toBeVisible();
  await visitor.close();
});
