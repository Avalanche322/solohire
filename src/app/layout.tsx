import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import Link from "next/link";

import { AppSidebar } from "@/components/app-sidebar";
import { Logo } from "@/components/logo";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext", "cyrillic"] });

export const metadata: Metadata = { title: { default: "SoloHire", template: "%s · SoloHire" }, description: "My job search" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const kept = await cookies();
  const theme = kept.get("theme")?.value;
  return (
    <html lang="en" className={`${geist.variable} antialiased ${theme === "dark" || theme === "light" ? theme : ""}`}>
      <body>
        <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm">Skip to content</a>
        <SidebarProvider defaultOpen={kept.get("sidebar_state")?.value !== "false"}>
          <AppSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-center gap-2 border-b bg-sidebar px-3 py-2 md:hidden">
              <SidebarTrigger className="size-9" /><Link href="/"><Logo /></Link>
            </header>
            <main id="content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none sm:px-6">{children}</main>
          </div>
        </SidebarProvider>
      </body>
    </html>
  );
}
