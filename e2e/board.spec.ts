import { expect, test } from "./test";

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

test("a card dragged to the side of the board scrolls it, there and back", async ({ page }) => {
  await addApplication("React Developer", "Litware");
  await page.goto("/applications");
  const column = (status: string) => page.getByRole("region", { name: status });
  await expect(column("Rejected")).not.toBeInViewport({ ratio: 0.9 });

  const drag = async (from: string, to: string, side: "left" | "right") => {
    const board = (await page.getByRole("region", { name: "Draft" }).locator("..").boundingBox())!;
    const card = (await column(from).getByRole("listitem").boundingBox())!;
    await page.mouse.move(card.x + 20, card.y + card.height - 8);
    await page.mouse.down();
    // Near the right side, then past the left one: Chrome itself scrolls only right at the side.
    const x = side === "right" ? board.x + board.width - 60 : board.x - 40;
    // The mouse is held there. Playwright reports a drag only when it moves, so it trembles a little.
    let tremble = 0;
    await expect(async () => {
      await page.mouse.move(x + (tremble++ % 2), board.y + 200);
      await expect(column(to)).toBeInViewport({ ratio: 0.99, timeout: 50 });
    }).toPass({ intervals: [50], timeout: 10_000 });
    const target = (await column(to).boundingBox())!;
    await page.mouse.move(target.x + target.width / 2, target.y + 200, { steps: 3 });
    await saved(page, () => page.mouse.up());
    await expect(column(to).getByRole("listitem")).toHaveCount(1);
  };
  await drag("Draft", "Rejected", "right");
  await drag("Rejected", "Draft", "left");
});
