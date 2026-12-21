"use client";

import { MoonIcon, SunIcon } from "lucide-react";

import { SidebarMenuButton } from "@/components/ui/sidebar";

/** Switches light and dark. The cookie lets the server send the right one at once, without a flash. */
export function ThemeButton() {
  const change = () => {
    const root = document.documentElement;
    const dark = root.classList.contains("dark") || (!root.classList.contains("light") && matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.remove("light", "dark");
    root.classList.add(dark ? "light" : "dark");
    document.cookie = `theme=${dark ? "light" : "dark"}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <SidebarMenuButton onClick={change} tooltip="Switch theme">
      <MoonIcon className="dark:hidden" /><SunIcon className="hidden dark:block" />
      <span className="dark:hidden">Dark theme</span><span className="hidden dark:inline">Light theme</span>
    </SidebarMenuButton>
  );
}
