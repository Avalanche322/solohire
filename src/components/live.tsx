"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** Refreshes the page every few seconds while background work is going on. */
export function Refresher({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 3_000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}

/** Runs an action once the page is open, e.g. to mark a posting as seen. */
export function OnOpen({ action }: { action: () => Promise<void> }) {
  const [, start] = useTransition();
  useEffect(() => start(action), [action]);
  return null;
}

/** A button inside a form that asks first, then sends the form. */
export function ConfirmButton({ title, detail, children, destructive, disabled }: { title: string; detail?: string; children: React.ReactNode; destructive?: boolean; disabled?: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button ref={button} type="button" variant="outline" className={destructive ? "text-destructive hover:text-destructive" : ""} disabled={disabled}>{children}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {detail && <AlertDialogDescription>{detail}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={() => button.current?.closest("form")?.requestSubmit()}>{children}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
