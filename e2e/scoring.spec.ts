import { expect, test } from "@playwright/test";

import { addPosting, reset } from "./seed";

test.beforeEach(reset);

test("a posting is scored, with a summary and the reasons", async ({ page }) => {
  const id = await addPosting({ title: "Full Stack Engineer", company: "Litware" });
  await page.goto(`/jobs?id=${id}`);
  await page.getByRole("button", { name: "Score this posting" }).click();
  // Two required points of weight 3 are met, a nice-to-have of weight 1 isn't.
  await expect(page.getByRole("heading", { name: "Fit: 86 of 100" })).toBeVisible();
  const article = page.getByRole("article");
  await expect(article.getByText("Building the invoices of a payments product.")).toBeVisible();
  await expect(article.getByText("You built a refunds dashboard.")).toBeVisible();
  await expect(article.getByText("Your profile has no Kubernetes.")).toBeVisible();
  await expect(article.getByText("You show 2 of 2 required points and 0 of 1 nice-to-have.")).toBeVisible();
  await article.getByText("From your profile").first().click();
  await expect(article.getByText(/Built the refunds dashboard in React|Tech: React/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Score again" })).toBeVisible();
});
