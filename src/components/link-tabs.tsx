"use client";

import Link, { useLinkStatus } from "next/link";

import { tabsListVariants, tabsTriggerClass } from "@/components/ui/tabs";

/** Tabs that go to another address, looking like shadcn Tabs. */
export function LinkTabs({ label, tabs }: { label: string; tabs: { href: string; label: React.ReactNode; active: boolean }[] }) {
  return (
    <nav aria-label={label} data-orientation="horizontal" className="group/tabs w-fit max-w-full">
      <div data-variant="default" className={tabsListVariants()}>
        {tabs.map((tab) => (
          <Link key={tab.href} href={tab.href} scroll={false} aria-current={tab.active ? "page" : undefined} data-state={tab.active ? "active" : "inactive"} className={`${tabsTriggerClass} px-3`}>
            <Pending>{tab.label}</Pending>
          </Link>
        ))}
      </div>
    </nav>
  );
}

function Pending({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={pending ? "opacity-60" : ""}>{children}</span>;
}
