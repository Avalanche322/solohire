import { expect, test } from "@playwright/test";

import { reset } from "./seed";

test.beforeEach(reset);

test("changes to the profile are kept", async ({ page }) => {
  await page.goto("/profile");
  await page.getByLabel("Headline").fill("Product Engineer");
  await page.getByRole("group", { name: "Levels you want" }).getByRole("checkbox", { name: "Senior" }).click();
  await page.getByRole("textbox", { name: "Add a skill" }).first().fill("GraphQL");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Add certification" }).click();
  await page.getByLabel("Issued by").fill("Example Institute");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Headline")).toHaveValue("Product Engineer");
  await expect(page.getByRole("group", { name: "Levels you want" }).getByRole("checkbox", { name: "Senior" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Remove GraphQL" })).toBeVisible();
  await expect(page.getByLabel("Issued by")).toHaveValue("Example Institute");
});
