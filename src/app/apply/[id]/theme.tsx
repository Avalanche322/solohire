"use client";

import { useOptimistic, useTransition } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { setTheme } from "../../documents/actions";

export function ThemeToggle({ id, theme, themes }: { id: string; theme: string; themes: [string, string][] }) {
  const [shown, show] = useOptimistic(theme);
  const [, start] = useTransition();
  return (
    <ToggleGroup type="single" variant="outline" aria-label="Look of the document" value={shown} onValueChange={(value) => { if (value && value !== shown) start(async () => { show(value); await setTheme(id, value); }); }}>
      {themes.map(([value, label]) => <ToggleGroupItem key={value} value={value} className="px-3">{label}</ToggleGroupItem>)}
    </ToggleGroup>
  );
}
