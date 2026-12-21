"use client";

import { BriefcaseIcon, ColumnsIcon, LayoutDashboardIcon, PlusIcon, SearchIcon, SettingsIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "@/components/logo";
import { ThemeButton } from "@/components/theme";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

const ADD = "/jobs/add";

const GROUPS = [
  { label: null, pages: [["/", "Dashboard", LayoutDashboardIcon]] },
  { label: "Job search", pages: [["/jobs", "Jobs", BriefcaseIcon], ["/applications", "Applications", ColumnsIcon], ["/searches", "Searches", SearchIcon]] },
  { label: "You", pages: [["/profile", "Profile", UserIcon], ["/settings", "Settings", SettingsIcon]] },
] as const;

export function AppSidebar() {
  const path = usePathname();
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      {/* One landmark for all of it, so the name and the add button aren't left outside. */}
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
      <SidebarHeader className="flex-row items-center justify-between">
        <Link href="/" onClick={() => setOpenMobile(false)} className="px-1 text-base group-data-[collapsible=icon]:hidden"><Logo /></Link>
        <SidebarTrigger />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip="Add a posting" className="bg-primary font-medium text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground data-[active=true]:bg-primary data-[active=true]:text-primary-foreground">
                <Link href={ADD} aria-current={path === ADD ? "page" : undefined} onClick={() => setOpenMobile(false)}><PlusIcon /><span>Add a posting</span></Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        {GROUPS.map((group) => (
            <SidebarGroup key={group.label ?? "top"} className={group.label ? "" : "pt-0"}>
              {group.label && <SidebarGroupLabel>{group.label}</SidebarGroupLabel>}
              <SidebarMenu>
                {group.pages.map(([href, label, Icon]) => {
                  const here = href === "/" ? path === "/" : path.startsWith(href) && path !== ADD;
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton asChild isActive={here} tooltip={label}>
                        <Link href={href} aria-current={here ? "page" : undefined} onClick={() => setOpenMobile(false)}><Icon /><span>{label}</span></Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))}
      </SidebarContent>
      </nav>
      <SidebarFooter><SidebarMenu><SidebarMenuItem><ThemeButton /></SidebarMenuItem></SidebarMenu></SidebarFooter>
    </Sidebar>
  );
}
