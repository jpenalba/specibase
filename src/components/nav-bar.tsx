"use client";

import Link from "next/link";
import { CurrentUser } from "@/lib/current-user";
import { AccountMenu } from "@/components/account/account-menu";
import { NotificationBell } from "@/components/account/notification-bell";
import { Logo } from "@/components/logo";
import { MobileNav } from "@/components/mobile-nav";
import { ThemeToggle } from "./theme-toggle";

// The app's section links (Projects/Database/Collections/Protocols/Logs)
// and the logo/"Specibase" branding both live in SideNav
// (src/components/side-nav.tsx) now, not here — this bar is just the
// account cluster (notifications, profile, theme) on the right, plus
// (below the `md` breakpoint, where SideNav hides itself) the hamburger
// that opens MobileNav's dropdown version of those same links. The
// brand block below is shown in two cases: always for a signed-out
// visitor (SideNav never renders for one, so a page like /login would
// otherwise show no branding anywhere at all), and on mobile for a
// signed-in one, since SideNav — which normally carries it — is hidden
// there too. `relative` so MobileNav's dropdown panel, itself
// `absolute`, anchors to this bar and spans the full page width.
export function NavBar({ user }: { user: CurrentUser | null }) {
  return (
    <nav className="relative border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center gap-1 px-6 py-3 sm:px-10">
        {user && (
          <div className="flex items-center gap-2 md:hidden">
            <MobileNav />
            <Link href="/" className="flex items-center gap-2">
              <Logo width={28} height={30} />
              <span className="text-lg font-semibold">Specibase</span>
            </Link>
          </div>
        )}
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
