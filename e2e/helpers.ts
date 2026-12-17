import { type Page, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local" });

export const PASSWORD = "ShowUp!Demo1";
export const ACCOUNTS = {
  admin: "admin@demo.showup.test",
  labelOwner: "label.owner@demo.showup.test",
  labelMember: "label.member@demo.showup.test",
  mia: "creator.mia@demo.showup.test",
  jay: "creator.jay@demo.showup.test",
  leo: "creator.leo@demo.showup.test",
  ava: "creator.ava@demo.showup.test",
  nia: "creator.nia@demo.showup.test",
  manager: "manager@demo.showup.test",
};

/**
 * The suite signs the same demo accounts in many times; clear the sign-in
 * rate-limit counter first so the real limit (10 per 5 min) doesn't trip.
 */
async function resetSignInLimit(email: string) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  await db.from("rate_limits").delete().eq("key", `auth.sign_in:${email.toLowerCase()}`);
}

export async function signIn(page: Page, email: string) {
  await resetSignInLimit(email);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 30_000 });
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await page.waitForURL("**/");
}

/**
 * A valid PNG for upload fields. `sizeBytes` pads it (after the image data)
 * to a realistic phone-photo size; image readers ignore the trailing bytes.
 */
export function pngFixture(name = "proof.png", sizeBytes = 0) {
  const base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const png = Buffer.from(base64, "base64");
  const buffer = sizeBytes > png.length ? Buffer.concat([png, Buffer.alloc(sizeBytes - png.length)]) : png;
  return { name, mimeType: "image/png", buffer };
}

/** Today's show date (US time, Hawaii), matching the app's showToday(). */
export function todayISO(): string {
  return new Date(Date.now() - 10 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * An application deadline (datetime-local) three hours out, so it hasn't
 * passed whatever time of day the suite runs. "Today 23:00" broke in CI
 * (UTC) between 23:00 and midnight.
 */
export function soonDeadlineLocal(): string {
  const d = new Date(Date.now() + 3 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "YYYY-MM-DD" n days from today (UTC), so test dates never slide into the past. */
export function daysFromToday(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
}
