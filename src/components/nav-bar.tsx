"use client";

import Link from "next/link";
import { CurrentUser } from "@/lib/current-user";
import { AccountMenu } from "@/components/account/account-menu";
import { NotificationBell } from "@/components/account/notification-bell";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "./theme-toggle";

// The app's section links (Projects/Database/Collections/Protocols/Logs)
// and the logo/"Specibase" branding both live in SideNav
// (src/components/side-nav.tsx) now, not here — this bar is just the
// account cluster (notifications, profile, theme) on the right. The
// brand block below is the one exception: SideNav only renders for a
// signed-in user (same as the links it holds would just bounce a
// signed-out one to /login), so a page like /login would otherwise show
// no branding anywhere at all.
export function NavBar({ user }: { user: CurrentUser | null }) {
  return (
    <nav className="border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center gap-1 px-6 py-3 sm:px-10">
        {!user && (
          <Link href="/" className="mr-4 flex items-center gap-2">
            <Logo width={41} height={44} />
            <span className="text-xl font-semibold">Specibase</span>
          </Link>
        )}
        <div className="ml-auto flex items-center gap-2">
          {user && <NotificationBell />}
          {user && <AccountMenu user={user} />}
          <ThemeToggle />
        </div>
      </div>
    </nav>
  );
}
