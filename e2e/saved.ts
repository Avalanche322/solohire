import type { Page } from "@playwright/test";

/** Does something that shows at once and is saved after, and waits until it is saved: leaving the page sooner would stop it. */
export async function saved(page: Page, act: () => Promise<void>): Promise<void> {
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST" && response.ok()).then((response) => response.finished()), act()]);
}
