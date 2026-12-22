import { test as base, type Page } from "@playwright/test";

/** React has taken over every control of the page. Until then it may put a field back to what the server sent, or move the cursor in it. */
const ready = (page: Page) =>
  page.waitForFunction(() => {
    // Hidden fields are left out: React adds some of its own to forms and never takes those over.
    const parts = document.querySelectorAll("main, main input:not([type=hidden]), main textarea, main select, main button");
    return parts.length > 0 && [...parts].every((part) => Object.keys(part).some((key) => key.startsWith("__reactProps$")));
  }, undefined, { timeout: 15_000 });

/** Pages are used only once they're ready: a test types sooner than anyone could, above all on a slow computer. */
export const test = base.extend({
  page: async ({ page }, give) => {
    for (const name of ["goto", "reload"] as const) {
      const load = page[name].bind(page) as (...args: unknown[]) => ReturnType<Page["goto"]>;
      Object.assign(page, { [name]: async (...args: unknown[]) => { const response = await load(...args); await ready(page); return response; } });
    }
    await give(page);
  },
});

export { expect } from "@playwright/test";
