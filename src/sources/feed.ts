import { XMLParser } from "fast-xml-parser";

import { SourceError } from "./types";

const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, isArray: (name) => name === "item" || name === "category" || name === "url" || name === "sitemap" });

export type FeedItem = { title: string; link: string; description: string; pubDate: string };

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function readFeed(xml: string): FeedItem[] {
  const channel = (parser.parse(xml) as { rss?: { channel?: { item?: Record<string, unknown>[] } } }).rss?.channel;
  if (!channel) throw new SourceError("The site's feed has changed and can't be read.");
  return (channel.item ?? []).map((item) => ({ title: text(item.title), link: text(item.link), description: text(item.description), pubDate: text(item.pubDate) }));
}
