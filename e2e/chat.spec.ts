import type { Page } from "@playwright/test";
import { expect, test } from "./test";

import { addApplication, reset } from "./seed";

let id: string;
test.beforeEach(async ({ page }) => {
  await reset();
  id = await addApplication("Full Stack Engineer", "Litware");
  await page.goto(`/apply/${id}`);
});

const send = async (page: Page, text: string) => {
  await page.getByRole("textbox", { name: /A change to the resume/ }).fill(text);
  await page.keyboard.press("Enter");
};

test("a request changes the resume", async ({ page }) => {
  await page.getByRole("button", { name: "Make the summary shorter" }).click();
  await page.getByRole("button", { name: "Send" }).click();
  const log = page.getByRole("log");
  await expect(log.getByText("It is shorter now.")).toBeVisible();
  await expect(log.getByText("Saved as a new version")).toBeVisible();
  await expect(page.frameLocator('iframe[title="Preview"]').getByText("Builds payment products.", { exact: true })).toBeVisible();
});

test("a question is answered and changes nothing", async ({ page }) => {
  await send(page, "Have you built dashboards?");
  const log = page.getByRole("log");
  await expect(log.getByText("Yes. At Northwind Pay I built the refunds dashboard.")).toBeVisible();
  await expect(log.getByText("Nothing changed")).toBeVisible();
  await expect(page.frameLocator('iframe[title="Preview"]').getByText("Builds payment products in React and Node.js.")).toBeVisible();
});

test("a request that failed is tried again", async ({ page }) => {
  await send(page, "break once");
  const log = page.getByRole("log");
  await log.getByRole("button", { name: "Try again" }).click();
  await expect(log.getByText("It is shorter now.")).toBeVisible();
  await expect(log.getByText("break once")).toHaveCount(1);
});
