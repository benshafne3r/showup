import { test, expect } from "@playwright/test";

/**
 * Browser page translation (Edge, Chrome) swaps text for its own <font> tags.
 * A submit button whose bare text React later removes then crashed the page
 * ("removeChild ... not a child of this node"). The button keeps its labels in
 * elements React owns, so a translated page still submits.
 */

test("sign-in still works after the browser translated the page", async ({ page }) => {
  const crashes: string[] = [];
  page.on("pageerror", (e) => crashes.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("removeChild")) crashes.push(m.text());
  });

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`nobody-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("not-the-password");

  // What a translator does: replace each text node with <font>translated</font>.
  const translate = () => {
    const button = document.querySelector('button[type="submit"]')!;
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      if (text.parentElement?.tagName === "FONT") continue;
      const font = document.createElement("font");
      font.textContent = text.data;
      text.replaceWith(font);
    }
  };
  await page.evaluate(translate);
  // Keep translating as the label changes, like the real thing.
  await page.evaluate((src) => {
    const run = new Function(`return (${src})`)() as () => void;
    new MutationObserver(run).observe(document.querySelector('button[type="submit"]')!, {
      childList: true,
      subtree: true,
    });
  }, translate.toString());

  await page.locator('button[type="submit"]').click();
  await expect(page.locator('form p[role="alert"]')).toBeVisible();
  await expect(page.locator('button[type="submit"]')).toBeEnabled();
  expect(crashes).toEqual([]);
});
