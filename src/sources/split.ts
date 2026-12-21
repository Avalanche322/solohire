import type { RawPosting, SourceContext } from "./types";

// A feed only holds its newest entries. When a full one doesn't reach back to
// the last run, postings may have slipped past; narrower requests reach further.

type Page = { postings: RawPosting[]; full: boolean };

const oldest = (postings: RawPosting[]) => Math.min(...postings.map((posting) => posting.postedAt?.getTime() ?? Infinity));

export const hasGap = (page: Page, since: Date | null) => page.full && since !== null && oldest(page.postings) > since.getTime();

/** Reads `base`; after a gap also every request of `narrower`, and warns when one of those still has a gap. */
export async function readWithoutGaps(base: () => Promise<Page>, narrower: (() => Promise<Page>)[], context: SourceContext, keyword: string) {
  const first = await base();
  const pages = [first];
  let gap = hasGap(first, context.since);
  if (gap && narrower.length > 0) {
    gap = false;
    for (const read of narrower) {
      const page = await read();
      pages.push(page);
      gap ||= hasGap(page, context.since);
    }
  }
  const byId = new Map(pages.flatMap((page) => page.postings).map((posting) => [posting.externalId, posting]));
  return { postings: [...byId.values()], warnings: gap ? [`“${keyword}” has more new postings than the feed shows. Make the search narrower or check it more often.`] : [] };
}
