import { Card } from "@/components/ui/card";
import { SOURCE_LABELS } from "@/sources/labels";
import { loadQuotas } from "@/sources/quota";

/** What is left of the plans LinkedIn and Indeed are read with. */
export async function Quotas() {
  const quotas = await loadQuotas();
  if (quotas.length === 0) return null;
  return (
    <section aria-label="What is left of your plans" className="grid gap-3 sm:grid-cols-2">
      {quotas.map(({ source, service, quota, error }) => (
        <Card key={source} className="gap-0 px-5 py-4 text-sm">
          <h2 className="text-muted-foreground">{SOURCE_LABELS[source]}, through {service}</h2>
          {quota ? (
            <>
              <p className="mt-1 tabular-nums"><span className={`text-lg font-semibold ${quota.share < 0.1 ? "text-warning" : ""}`}>{quota.left}</span> of {quota.limit} left</p>
              <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${quota.share < 0.1 ? "bg-warning" : "bg-primary"}`} style={{ width: `${quota.share * 100}%` }} /></div>
              <p className="mt-2 text-muted-foreground">{quota.note}</p>
            </>
          ) : <p className="mt-1 break-words text-destructive">{error}</p>}
        </Card>
      ))}
    </section>
  );
}

export const QuotasLoading = () => <p role="status" className="text-sm text-muted-foreground">Asking Apify and TheirStack what is left…</p>;
