import { expect, test } from "@playwright/test";

import { saved } from "./saved";
import { addApplication, reset } from "./seed";

test.beforeEach(reset);

test("a card moves with its menu and by dragging, and stays there", async ({ page }) => {
  await addApplication("React Developer", "Litware");
  await addApplication("Node Engineer", "Proseware", "SENT");
  await page.goto("/applications");
  const card = (status: string, title: string) => page.getByRole("region", { name: status }).getByRole("listitem").filter({ hasText: title });

  await page.getByRole("button", { name: "Actions for React Developer" }).click();
  await saved(page, () => page.getByRole("menuitemradio", { name: "Sent" }).click());
  await expect(card("Sent", "React Developer")).toBeVisible();

  await saved(page, () => card("Sent", "Node Engineer").dragTo(page.getByRole("region", { name: "Screening" })));
  await expect(card("Screening", "Node Engineer")).toBeVisible();

  await page.reload();
  await expect(card("Sent", "React Developer")).toBeVisible();
  await expect(card("Screening", "Node Engineer")).toBeVisible();

  await page.getByRole("searchbox", { name: /Search applications/ }).fill("proseware");
  await expect(card("Sent", "React Developer")).toBeHidden();
  await expect(card("Screening", "Node Engineer")).toBeVisible();
});
