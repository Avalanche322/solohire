import { expect, test } from "@playwright/test";

import { saved } from "./saved";
import { addPosting, reset } from "./seed";

test.beforeEach(reset);

test("applying writes a resume and a letter, scores the posting and follows its status", async ({ page }) => {
  const id = await addPosting({ title: "Full Stack Engineer", company: "Litware" });
  await page.goto(`/jobs?id=${id}`);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(`/apply/${id}`);
  const preview = page.frameLocator('iframe[title="Preview"]');
  await expect(preview.getByText("Builds payment products in React and Node.js.")).toBeVisible({ timeout: 20_000 });

  const parts = page.getByRole("navigation", { name: "Parts of the application" });
  await parts.getByRole("link", { name: "Cover letter" }).click();
  await expect(preview.getByText("At Northwind Pay I built the refunds dashboard.")).toBeVisible({ timeout: 20_000 });
  await parts.getByRole("link", { name: "Fit 86" }).click();
  await expect(page.getByRole("heading", { name: "Fit: 86 of 100" })).toBeVisible();

  await page.getByRole("button", { name: "Status: Draft. Change it" }).click();
  await saved(page, () => page.getByRole("menuitemradio", { name: "Sent" }).click());
  await expect(page.getByRole("button", { name: "Status: Sent. Change it" })).toBeVisible();
  await page.goto("/applications");
  await expect(page.getByRole("region", { name: "Sent" }).getByRole("link", { name: "Full Stack Engineer" })).toBeVisible();
});
