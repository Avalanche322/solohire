"use client";

import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** The value a choice like "All sites" sends, since a shadcn Select can't hold an empty one. */
export const ANY = "any";

/** A shadcn Select that sends its value with the form around it. */
export function FormSelect({ name, defaultValue, options, label, className }: { name: string; defaultValue: string; options: (readonly [string, string])[]; label?: string; className?: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <Select name={name} value={value} onValueChange={setValue}>
      <SelectTrigger aria-label={label} className={className}>
        {/* Given here so the choice shows before the page's scripts run. */}
        <SelectValue>{options.find(([option]) => option === value)?.[1]}</SelectValue>
      </SelectTrigger>
      <SelectContent>{options.map(([option, text]) => <SelectItem key={option} value={option}>{text}</SelectItem>)}</SelectContent>
    </Select>
  );
}
