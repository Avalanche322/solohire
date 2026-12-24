import { expect, test } from "./test";

import { addPosting, db, reset } from "./seed";

test.beforeEach(reset);

test("the filters narrow the list at once, and clear", async ({ page }) => {
  await addPosting({ title: "React Developer", company: "Litware", source: "DOU", remote: true });
  await addPosting({ title: "Node Engineer", company: "Proseware", source: "DJINNI" });
  await addPosting({ title: "Web Engineer", company: "Tailspin", source: "LINKEDIN" });
  await addPosting({ title: "Old Role", company: "Fabrikam", daysAgo: 20 });
  await page.goto("/jobs");
  const filters = page.getByRole("search");
  await expect(filters.getByRole("status")).toHaveText("3 postings");
  await expect(filters.getByRole("button", { name: "Clear filters" })).toBeHidden();

  await filters.getByRole("searchbox", { name: "Search postings" }).fill("litware");
  await expect(filters.getByRole("status")).toHaveText("1 posting");
  await expect(page.getByRole("link", { name: /React Developer/ })).toBeVisible();
  await filters.getByRole("button", { name: "Clear filters" }).click();
  await expect(filters.getByRole("status")).toHaveText("3 postings");

  await filters.getByRole("button", { name: "Sites: All sites" }).click();
  await page.getByRole("menuitemcheckbox", { name: "DOU" }).click();
  await expect(filters.getByRole("status")).toHaveText("1 posting");
  await page.getByRole("menuitemcheckbox", { name: "Djinni" }).click();
  await expect(filters.getByRole("status")).toHaveText("2 postings");
  await page.keyboard.press("Escape");
  await filters.getByRole("checkbox", { name: "Remote" }).click();
  await expect(filters.getByRole("status")).toHaveText("1 posting");
  await page.reload();
  await expect(filters.getByRole("button", { name: "Sites: DOU, Djinni" })).toBeVisible();
  await expect(filters.getByRole("status")).toHaveText("1 posting");
  await filters.getByRole("button", { name: "Clear filters" }).click();

  await filters.getByRole("combobox", { name: "Posted" }).click();
  await page.getByRole("option", { name: "Posted any time" }).click();
  await expect(filters.getByRole("status")).toHaveText("4 postings");
});

test("the filters last chosen are still there after leaving Jobs", async ({ page }) => {
  await addPosting({ title: "React Developer", company: "Litware", source: "DOU", remote: true });
  const node = await addPosting({ title: "Node Engineer", company: "Proseware", source: "DJINNI" });
  await addPosting({ title: "Old Role", company: "Fabrikam", source: "DOU", remote: true, daysAgo: 20 });
  const search = await db.savedSearch.create({ data: { name: "Backend", titles: ["Node Engineer"] } });
  await page.goto("/jobs");
  const filters = page.getByRole("search");
  const count = filters.getByRole("status");
  const menu = page.getByRole("navigation", { name: "Main" });
  const comeBack = async () => {
    await menu.getByRole("link", { name: "Applications" }).click();
    await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
    await menu.getByRole("link", { name: "Jobs" }).click();
  };
  await filters.getByRole("checkbox", { name: "Remote" }).click();
  await expect(count).toHaveText("1 posting");
  await filters.getByRole("combobox", { name: "Posted" }).click();
  await page.getByRole("option", { name: "Last 30 days" }).click();
  await expect(count).toHaveText("2 postings");
  await comeBack();
  await expect(count).toHaveText("2 postings");
  await expect(filters.getByRole("checkbox", { name: "Remote" })).toBeChecked();
  await expect(filters.getByRole("combobox", { name: "Posted" })).toHaveText("Last 30 days");

  // Back goes to what was there before, not to the last choice again.
  await page.goBack();
  await page.goBack();
  await expect(count).toHaveText("2 postings");
  await page.goBack();
  await expect(count).toHaveText("1 posting");

  // A link to a posting opens it, and one that names a filter is followed as it is.
  await page.goto(`/jobs?id=${node}`);
  await expect(page.getByRole("heading", { name: "Node Engineer" })).toBeVisible();
  await expect(count).toHaveText("2 postings");
  await page.goto("/jobs?days=7");
  await expect(count).toHaveText("2 postings");
  await expect(filters.getByRole("checkbox", { name: "Remote" })).not.toBeChecked();

  // A search deleted since doesn't stay chosen.
  await filters.getByRole("combobox", { name: "Saved search" }).click();
  await page.getByRole("option", { name: "Backend" }).click();
  await expect(count).toHaveText("0 postings");
  await db.savedSearch.delete({ where: { id: search.id } });
  await comeBack();
  await expect(count).toHaveText("2 postings");
  await expect(filters.getByRole("combobox", { name: "Saved search" })).toHaveText("All searches");

  await filters.getByRole("checkbox", { name: "Remote" }).click();
  await expect(count).toHaveText("1 posting");
  await filters.getByRole("button", { name: "Clear filters" }).click();
  await expect(count).toHaveText("2 postings");
  await comeBack();
  await expect(count).toHaveText("2 postings");
  await expect(filters.getByRole("button", { name: "Clear filters" })).toBeHidden();
});

test("a posting is saved, dismissed and moved back", async ({ page }) => {
  await addPosting({ title: "React Developer", company: "Litware" });
  await page.goto("/jobs");
  const tab = (name: string) => page.getByRole("link", { name, exact: true });
  const inList = page.getByRole("listitem").getByRole("link", { name: /React Developer/ });
  await inList.click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Move to inbox" })).toBeVisible();
  await tab("Saved").click();
  await inList.click();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("button", { name: "Dismiss" })).toBeHidden();
  await tab("Dismissed").click();
  await inList.click();
  await page.getByRole("button", { name: "Move to inbox" }).click();
  await expect(page.getByRole("button", { name: "Move to inbox" })).toBeHidden();
  await tab("Inbox").click();
  await expect(inList).toBeVisible();
});

test("one job posted twice is one line, and applying takes both out of the inbox", async ({ page }) => {
  const [first, second] = [await addPosting({ title: "Node Engineer", company: "Fabrikam", source: "DJINNI", daysAgo: 1 }), await addPosting({ title: "Node Engineer", company: "Fabrikam" })];
  await db.posting.update({ where: { id: second }, data: { groupKey: "one-job", place: "Gdansk", cities: ["gdansk"] } });
  await db.posting.update({ where: { id: first }, data: { groupKey: "one-job" } });
  await page.goto("/jobs");
  await expect(page.getByRole("status").filter({ hasText: /^1 posting$/ })).toBeVisible();
  await page.getByRole("link", { name: /Node Engineer.*1 more of this job/ }).click();
  await expect(page.getByRole("heading", { name: "The same job, posted 1 more time" })).toBeVisible();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(`/apply/${second}`);
  await page.goto("/jobs");
  await expect(page.getByRole("status").filter({ hasText: /^0 postings$/ })).toBeVisible();
  await page.goto(`/jobs?status=SAVED&id=${first}`);
  await expect(page.getByText("You already have an application for this job")).toBeVisible();
});

test("a posting is added by hand", async ({ page }) => {
  await page.goto("/jobs/add");
  await page.getByLabel("Text of the posting").fill("We need someone who knows React and PostgreSQL.");
  await page.getByRole("button", { name: "Add posting" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Add the job title." })).toBeVisible();
  await expect(page.getByLabel("Text of the posting")).toHaveValue("We need someone who knows React and PostgreSQL.");
  await page.getByLabel("Job title").fill("Web Engineer");
  await page.getByLabel("Company").fill("Tailspin");
  await page.getByRole("button", { name: "Add posting" }).click();
  await expect(page.getByRole("heading", { name: "Web Engineer" })).toBeVisible();
  await expect(page).toHaveURL(/status=SAVED/);
});
