export function salaryText(posting: { salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null; salaryPeriod: string | null; salaryApprox?: boolean }): string {
  const { salaryMin: min, salaryMax: max, salaryCurrency: currency, salaryPeriod: period } = posting;
  if (!currency || (!min && !max)) return "";
  const amount = (value: number) => value.toLocaleString("en-US");
  const range = min && max ? (min === max ? amount(min) : `${amount(min)}–${amount(max)}`) : min ? `from ${amount(min)}` : `up to ${amount(max!)}`;
  return `${posting.salaryApprox ? "about " : ""}${range} ${currency} a ${period ?? "month"}`;
}

export const dayText = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
export const timeText = (date: Date) => date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** What else a group holds: "3 more with this description: Senior Developer, Lead Developer". Other titles come first, else the other cities. */
export function moreText(first: { title: string; cities: string[] }, more: { title: string; cities: string[] }[]): string {
  const plain = (text: string) => text.trim().toLowerCase();
  const others = (of: (posting: { title: string; cities: string[] }) => string[]) => {
    const known = new Set(of(first).map(plain));
    return more.flatMap(of).filter((text) => !known.has(plain(text)) && known.add(plain(text)));
  };
  const titles = others((posting) => [posting.title]);
  const cities = others((posting) => posting.cities).map((city) => city.replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase()));
  const named = titles.length > 0 ? titles : cities;
  const list = named.slice(0, 3).join(titles.length > 0 ? "; " : ", ") + (named.length > 3 ? " and others" : "");
  return `${more.length} more with this description${list && `: ${list}`}`;
}
