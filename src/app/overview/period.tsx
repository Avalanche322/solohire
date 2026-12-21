import { LinkTabs } from "@/components/link-tabs";
import { PERIODS, type Period } from "@/applications/stats";

export function PeriodSwitch({ period }: { period: Period }) {
  return (
    <LinkTabs label="Period" tabs={PERIODS.map(([value, text]) => ({
      href: `/?period=${value}`, active: value === period,
      label: text.startsWith("Last ") ? <><span className="max-sm:sr-only">Last </span>{text.slice(5)}</> : text,
    }))} />
  );
}
