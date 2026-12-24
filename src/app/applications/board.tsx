"use client";

import { EllipsisIcon } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";

import { isShown, SHOWS, summary, type Show } from "@/applications/board";
import { STATUS_LABELS, STATUSES } from "@/applications/status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { ApplicationStatus } from "@/generated/prisma/enums";

import { moveTo } from "./actions";
import { useEdgeScroll } from "./edge-scroll";
import { DOTS, StatusItems } from "./status-menu";

export type BoardCard = {
  id: string; postingId: string; status: ApplicationStatus; title: string; company: string; place: string; match: string; since: string;
  deadline: { text: string; past: boolean } | null;
  reminder: { day: string; text: string; due: boolean } | null;
};

/** Every application in a column by status. A card moves by dragging, or with its menu on a phone or keyboard. */
export function Board({ cards }: { cards: BoardCard[] }) {
  const [shown, put] = useOptimistic(cards, (current, moved: { id: string; status: ApplicationStatus }) =>
    current.map((card) => (card.id === moved.id ? { ...card, status: moved.status, since: "Today", deadline: moved.status === "DRAFT" ? card.deadline : null } : card)));
  const [, start] = useTransition();
  const [over, setOver] = useState<ApplicationStatus | null>(null);
  const [show, setShow] = useState<Show>("all");
  const [search, setSearch] = useState("");
  const columns = useRef<HTMLDivElement>(null);
  const scrollAtEdges = useEdgeScroll(columns);

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = shown.filter((card) => words.every((word) => `${card.title} ${card.company}`.toLowerCase().includes(word)));
  const due = shown.filter((card) => card.reminder?.due).length;
  const change = (id: string, status: ApplicationStatus) => {
    if (shown.find((card) => card.id === id)?.status === status) return;
    start(async () => {
      put({ id, status });
      await moveTo(id, status);
    });
  };

  return (
    <div className="flex flex-col gap-5 md:h-[calc(100dvh-3rem)]">
      <div>
        <h1 className="text-xl font-semibold">Applications</h1>
        <p className="mt-1 text-muted-foreground">
          {summary(shown.map((card) => card.status))}
          {due > 0 && <span className="text-warning"> {due === 1 ? "1 reminder is" : `${due} reminders are`} due.</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" className="w-full sm:w-72" placeholder="Search company or role" aria-label="Search applications by company or role" value={search} onChange={(event) => setSearch(event.target.value)} />
        <div role="group" aria-label="Which applications to show" className="flex flex-wrap gap-2">
          {(Object.keys(SHOWS) as Show[]).map((value) => (
            <Button key={value} type="button" variant="outline" aria-pressed={show === value} className="px-3 font-normal aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:aria-pressed:border-primary dark:aria-pressed:bg-accent" onClick={() => setShow(value)}>
              {SHOWS[value]} <span className="text-muted-foreground tabular-nums">{found.filter((card) => isShown(card.status, value)).length}</span>
            </Button>
          ))}
        </div>
        <p className="ml-auto text-sm text-muted-foreground max-lg:hidden">Drag a card to change its status</p>
      </div>
      <p role="status" className={words.length > 0 && found.length === 0 ? "text-sm text-muted-foreground" : "sr-only"}>{words.length > 0 && (found.length === 0 ? "No company or role matches this search." : `${found.length} found`)}</p>
      <div ref={columns} onDragStart={scrollAtEdges} className="relative grid gap-3 md:min-h-0 md:flex-1 md:auto-cols-[minmax(16rem,1fr)] md:grid-flow-col md:grid-rows-[minmax(0,1fr)] md:overflow-x-auto md:pb-2">
        {STATUSES.filter((status) => isShown(status, show)).map((status) => {
          const own = found.filter((card) => card.status === status);
          return (
            <section
              key={status} aria-label={STATUS_LABELS[status]}
              className={`flex min-h-0 flex-col rounded-xl ${over === status ? "bg-accent ring-2 ring-primary/40 ring-inset" : "bg-muted"} ${own.length === 0 ? "max-md:hidden" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setOver(status); }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null); }}
              onDrop={(event) => { event.preventDefault(); setOver(null); const id = event.dataTransfer.getData("text/plain"); if (shown.some((card) => card.id === id)) change(id, status); }}
            >
              <h2 className="flex items-center gap-2 px-4 pt-3.5 pb-2.5 text-sm font-medium">
                <span aria-hidden className={`size-2 rounded-full ${DOTS[status]}`} />
                {STATUS_LABELS[status]}
                <span className="ml-auto font-normal text-muted-foreground tabular-nums">{own.length}</span>
              </h2>
              <ul className="relative min-h-0 flex-1 space-y-2.5 px-2.5 pt-0.5 pb-2.5 md:overflow-y-auto">
                {own.map((card) => <Item key={card.id} card={card} onMove={(to) => change(card.id, to)} />)}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Item({ card, onMove }: { card: BoardCard; onMove: (status: ApplicationStatus) => void }) {
  return (
    <li draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", card.id); event.dataTransfer.effectAllowed = "move"; }} className="cursor-grab active:cursor-grabbing">
      <Card className="gap-0 p-3.5 text-sm shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-words text-muted-foreground">{card.company || "Company not given"}</p>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="-mt-1.5 -mr-1.5 size-8 shrink-0 text-muted-foreground" aria-label={`Actions for ${card.title}`}><EllipsisIcon /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild><Link href={`/apply/${card.postingId}`}>Resume, letter and fit</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href={`/applications/${card.id}`}>Reminder and history</Link></DropdownMenuItem>
              <DropdownMenuSeparator />
              <StatusItems status={card.status} onMove={onMove} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Link draggable={false} className="font-medium break-words hover:underline" href={`/apply/${card.postingId}`}>{card.title}</Link>
        {card.place && <p className="mt-1 break-words text-muted-foreground">{card.place}</p>}
        {card.deadline && <p className={`mt-2 w-fit rounded-md px-2 py-0.5 text-xs ${card.deadline.past ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning"}`}>{card.deadline.text}</p>}
        {card.reminder && <p className={`mt-2 text-xs break-words ${card.reminder.due ? "text-warning" : "text-muted-foreground"}`}>{card.reminder.day}: {card.reminder.text || "reminder"}</p>}
        <p className="mt-3 flex justify-between gap-2 border-t pt-2.5 text-xs text-muted-foreground">
          <span>{card.match || "Not scored"}</span><span>{card.since}</span>
        </p>
      </Card>
    </li>
  );
}
