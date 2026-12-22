import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { addApplication, reset } from "./seed";

test.beforeEach(reset);

test("a resume edited by hand is kept and downloads as a PDF", async ({ page }) => {
  const id = await addApplication("Full Stack Engineer", "Litware");
  await page.goto(`/apply/${id}?tab=edit`);
  await page.getByLabel("Summary").fill("Builds products people pay with.");
  await page.getByRole("group", { name: /Northwind Pay/ }).getByLabel("Job title").fill("Product Engineer");
  await page.getByRole("button", { name: "Save as a new version" }).click();
  const preview = page.frameLocator('iframe[title="Preview"]');
  await expect(preview.getByText("Builds products people pay with.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Summary")).toHaveValue("Builds products people pay with.");
  await expect(preview.getByText("Product Engineer")).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download PDF" }).click()]);
  expect(download.suggestedFilename()).toBe("CV_Full_Stack_Engineer_Olena_Testova.pdf");
  expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe("%PDF-");
});

test("a job without points can't be saved", async ({ page }) => {
  const id = await addApplication("Full Stack Engineer", "Litware");
  await page.goto(`/apply/${id}?tab=edit`);
  await page.getByRole("group", { name: /Contoso Travel/ }).getByLabel("Points").fill("");
  await page.getByRole("button", { name: "Save as a new version" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Contoso Travel/ })).toBeVisible();
  await page.goto(`/apply/${id}`);
  await expect(page.frameLocator('iframe[title="Preview"]').getByText("Rebuilt the booking flow")).toBeVisible();
});
