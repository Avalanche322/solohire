import "server-only";

import { chromium } from "playwright-core";

/** A failure worded for the screen. */
export class PdfError extends Error {}

/** Prints a page with the Chrome installed on this computer, in a window of its own that nobody sees. */
export async function printPdf(html: string): Promise<Buffer> {
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true, timeout: 30_000 });
  } catch (error) {
    console.error("[pdf]", error instanceof Error ? error.message.split("\n")[0] : "failed");
    throw new PdfError("Google Chrome couldn't be started. The app uses it to make PDFs, so it has to be installed.");
  }
  try {
    // The page needs neither scripts nor the network.
    const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
    const page = await context.newPage();
    await page.setContent(html, { timeout: 15_000 });
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
  } finally {
    await browser.close();
  }
}
