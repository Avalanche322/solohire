"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";

import { STATUS_LABELS, STATUSES } from "@/applications/status";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ApplicationStatus } from "@/generated/prisma/enums";

import { moveTo } from "./actions";

export const DOTS: Record<ApplicationStatus, string> = { DRAFT: "bg-stone-400", SENT: "bg-blue-500", SCREENING: "bg-teal-600", INTERVIEW: "bg-violet-500", OFFER: "bg-amber-500", ACCEPTED: "bg-green-600", REJECTED: "bg-red-500" };

/** The statuses to move an application to, inside a menu. */
export function StatusItems({ status, onMove }: { status: ApplicationStatus; onMove: (status: ApplicationStatus) => void }) {
  return (
    <>
      <DropdownMenuLabel>Move to</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={status} onValueChange={(value) => onMove(value as ApplicationStatus)}>
        {STATUSES.map((value) => <DropdownMenuRadioItem key={value} value={value}><span aria-hidden className={`size-2 rounded-full ${DOTS[value]}`} />{STATUS_LABELS[value]}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </>
  );
}

/** An application's status as a button that changes it. */
export function StatusButton({ id, status }: { id: string; status: ApplicationStatus }) {
  const [shown, show] = useOptimistic(status);
  const [, start] = useTransition();
  const change = (to: ApplicationStatus) => {
    if (to !== shown) start(async () => { show(to); await moveTo(id, to); });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" aria-label={`Status: ${STATUS_LABELS[shown]}. Change it`}><span aria-hidden className={`size-2 rounded-full ${DOTS[shown]}`} />{STATUS_LABELS[shown]}<ChevronDownIcon aria-hidden className="text-muted-foreground" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <StatusItems status={shown} onMove={change} />
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href={`/applications/${id}`}>Reminder and history</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
