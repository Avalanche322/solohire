import { expect, test } from "@playwright/test";

import { reset } from "./seed";

test.beforeEach(reset);

test("a search is created, changed, paused and deleted", async ({ page }) => {
  await page.goto("/searches/new");
  await page.getByLabel("Job titles", { exact: false }).first().fill("Full Stack Developer");
  await page.getByRole("button", { name: "Suggest titles" }).click();
  await page.getByRole("list", { name: "Suggested titles" }).getByRole("button", { name: "Web Developer" }).click();
  await page.getByLabel("Name").fill("Full stack");
  await page.getByRole("button", { name: "Create search" }).click();
  await expect(page).toHaveURL("/searches");
  await expect(page.getByRole("heading", { name: "Full stack" })).toBeVisible();
  await expect(page.getByText(/Full Stack Developer, Web Developer/)).toBeVisible();
  // The sites are out of reach here, which the page has to say.
  await expect(page.getByText("djinni.co couldn't be reached.")).toBeVisible({ timeout: 25_000 });

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Cities").fill("Warsaw");
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(page).toHaveURL("/searches");
  await expect(page.getByText(/Full Stack Developer, Web Developer.*Warsaw/)).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Delete search" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete search" }).click();
  await expect(page.getByText("No searches yet.", { exact: false })).toBeVisible();
});
