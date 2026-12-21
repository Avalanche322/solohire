import { parse, type HTMLElement, type Node } from "node-html-parser";

const BLOCKS = new Set(["P", "DIV", "UL", "OL", "LI", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "TR", "SECTION", "ARTICLE", "BLOCKQUOTE", "PRE"]);

/** HTML as readable text: paragraphs and list items keep their own lines. */
export function htmlToText(html: string): string {
  const root = parse(html, { comment: false });
  root.querySelectorAll("script, style, noscript, svg, template").forEach((node) => node.remove());
  let out = "";
  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      out += node.text.replace(/[\s ]+/g, " ");
      return;
    }
    const tag = (node as HTMLElement).tagName;
    const block = BLOCKS.has(tag);
    if (block) out += "\n";
    if (tag === "LI") out += "• ";
    node.childNodes.forEach(visit);
    if (block && tag !== "BR" && tag !== "LI") out += "\n";
  };
  visit(root);
  return tidy(out);
}

export const tidy = (text: string) =>
  text
    .replace(/\u0000/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/•\s*\n+/g, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Lower case, no accents, single spaces; keeps +, # and . so "C++", "C#" and "Node.js" stay themselves. */
export const normal = (value: string) =>
  value
    .replace(/[łŁ]/g, "l")
    .normalize("NFKD")
    .replace(/(?<=[a-z])\p{M}+/giu, "")
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}+#.]+/gu, " ")
    .replace(/\.(?=\s|$)/g, "")
    .trim();

// The same city in the languages the sites use.
const CITY_NAMES: Record<string, string> = {
  київ: "kyiv", kiev: "kyiv", львів: "lviv", lvov: "lviv", харків: "kharkiv", kharkov: "kharkiv", одеса: "odesa", odessa: "odesa",
  дніпро: "dnipro", запоріжжя: "zaporizhzhia", вінниця: "vinnytsia", "івано франківськ": "ivano frankivsk", ужгород: "uzhhorod",
  рівне: "rivne", тернопіль: "ternopil", чернівці: "chernivtsi", луцьк: "lutsk", полтава: "poltava", житомир: "zhytomyr", миколаїв: "mykolaiv",
  черкаси: "cherkasy", чернігів: "chernihiv", суми: "sumy", хмельницький: "khmelnytskyi", кропивницький: "kropyvnytskyi",
  варшава: "warsaw", warszawa: "warsaw", краків: "krakow", cracow: "krakow", вроцлав: "wroclaw", гданськ: "gdansk", познань: "poznan",
  лодзь: "lodz", катовіце: "katowice", берлін: "berlin", прага: "prague", praha: "prague", лісабон: "lisbon", нікосія: "nicosia", лімасол: "limassol",
};

export function cityKey(city: string): string {
  const key = normal(city.replace(/\(.*?\)/g, " "));
  return CITY_NAMES[key] ?? key;
}

export const cityKeys = (cities: string[]) => [...new Set(cities.map(cityKey).filter(Boolean))];

export const whole = (value: unknown): number | null => {
  const number = typeof value === "string" ? Number(value.replace(/[\s,]/g, "")) : value;
  return typeof number === "number" && Number.isFinite(number) && number > 0 && number < 1e9 ? Math.round(number) : null;
};

export function dateOf(value: unknown): Date | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
