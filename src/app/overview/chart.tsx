"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type Point = { label: string; range: string; first: number; second?: number };

/** Columns over time, with the same numbers as a table below. */
export function TimeChart({ title, total, names, points, empty }: { title: string; total: string; names: [string, string?]; points: Point[]; empty: string }) {
  const config: ChartConfig = { first: { label: names[0], color: "var(--chart-1)" }, ...(names[1] ? { second: { label: names[1], color: "var(--chart-2)" } } : {}) };
  const none = points.every((point) => point.first + (point.second ?? 0) === 0);
  return (
    <Card className="gap-4 py-5">
      <CardHeader className="gap-1 px-5">
        <CardTitle><h2>{title}</h2></CardTitle>
        {!none && <CardDescription>{total}</CardDescription>}
      </CardHeader>
      <CardContent className="px-5">
        {none ? <p className="text-sm text-muted-foreground">{empty}</p> : (
          <>
            <ChartContainer config={config} className="aspect-auto h-48 w-full">
              <BarChart data={points} accessibilityLayer title={title} margin={{ left: 0, right: 4, top: 4, bottom: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
                <YAxis allowDecimals={false} tick={{ fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={28} tickCount={4} />
                <ChartTooltip content={<ChartTooltipContent indicator="line" labelFormatter={(_, rows) => rows?.[0]?.payload?.range} />} />
                {names[1] && <ChartLegend content={<ChartLegendContent />} />}
                <Bar dataKey="first" stackId="all" fill="var(--color-first)" maxBarSize={24} radius={names[1] ? 0 : [4, 4, 0, 0]} stroke="var(--card)" strokeWidth={names[1] ? 1 : 0} isAnimationActive={false} />
                {names[1] && <Bar dataKey="second" stackId="all" fill="var(--color-second)" maxBarSize={24} radius={[4, 4, 0, 0]} stroke="var(--card)" strokeWidth={1} isAnimationActive={false} />}
              </BarChart>
            </ChartContainer>
            <details className="mt-3 text-sm">
              <summary className="w-fit text-muted-foreground hover:text-foreground">Show as a table</summary>
              <Table className="mt-2 tabular-nums">
                <TableHeader><TableRow className="hover:bg-transparent"><TableHead className="h-8 pl-0 font-normal text-muted-foreground">When</TableHead><TableHead className="h-8 text-right font-normal text-muted-foreground">{names[0]}</TableHead>{names[1] && <TableHead className="h-8 pr-0 text-right font-normal text-muted-foreground">{names[1]}</TableHead>}</TableRow></TableHeader>
                <TableBody>{points.map((point) => <TableRow key={point.range}><TableCell className="py-1.5 pl-0">{point.range}</TableCell><TableCell className="py-1.5 text-right">{point.first}</TableCell>{names[1] && <TableCell className="py-1.5 pr-0 text-right">{point.second}</TableCell>}</TableRow>)}</TableBody>
              </Table>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
