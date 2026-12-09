"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Database,
  FolderKanban,
  Archive,
  ClipboardList,
  History,
  Users,
  UserPlus,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { InviteUserDialog } from "@/components/account/invite-user-dialog";

// Same icons as the homepage's own capability cards (src/app/page.tsx) —
// Logs has no homepage card of its own, so it gets a reasonable icon of
// its own (History) rather than reusing one of the other four.
// Exported for mobile-nav.tsx, the dropdown-menu equivalent of this rail
// shown below the `md` breakpoint — both render the same set of links
// styled the same way, just in a different container.
export const LINKS = [
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/database", label: "Database", icon: Database },
  { href: "/collections", label: "Collections", icon: Archive },
  { href: "/protocols", label: "Protocols", icon: ClipboardList },
  { href: "/logs", label: "Logs", icon: History },
];

export const ITEM_CLASS =
  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground";
export const ACTIVE_ITEM_CLASS = "bg-accent font-medium text-accent-foreground";

// The app's main section nav — a fixed, full-height rail on the left
// (see app-shell.tsx, which reserves this same width on the main content
// column so nothing renders underneath it, and owns the collapsed state
// this component and that reserved width both need) rather than the old
// top-of-page link row, so it stays in place while a page's own content
// scrolls. Also absorbs the logo/"Specibase" branding that used to live
// in the top bar (nav-bar.tsx) — that bar now only holds the account
// cluster on the right. Collaborators and inviting someone new to
// Specibase live at this rail's bottom, moved out of the account
// dropdown (see account-menu.tsx) since they're account-wide actions,
// same category as everything above them, not profile/settings actions.
//
// Hidden below the `md` breakpoint — a fixed rail would permanently eat
// into a phone-sized viewport's width. mobile-nav.tsx takes its place
// there instead: a dropdown opened from the top bar, out of the way
// until the user actually wants it.
export function SideNav({
  collapsed,
  onToggleCollapsed,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const pathname = usePathname();
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <>
      <nav
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col bg-sidebar transition-[width] duration-150 md:flex",
          collapsed ? "w-16" : "w-56"
        )}
      >
        <Link href="/" className="flex items-center gap-2 p-4">
          <Logo width={collapsed ? 28 : 41} height={collapsed ? 30 : 44} />
          {!collapsed && <span className="truncate text-xl font-semibold">Specibase</span>}
        </Link>
        <button
          type="button"
          onClick={onToggleCollapsed}
          className={cn(ITEM_CLASS, "mx-3 mb-2")}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          title={collapsed ? "Expand menu" : "Collapse menu"}
        >
          {collapsed ? <PanelLeftOpen className="size-4 shrink-0" /> : <PanelLeftClose className="size-4 shrink-0" />}
          {!collapsed && "Collapse"}
        </button>
        {!collapsed && (
          <span className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Menu
          </span>
        )}
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden p-3">
          {LINKS.map(({ href, label, icon: Icon }) => {
            // Exact match everywhere except Projects, where a nested route
            // (a specific project's own tabs) should still show it active —
            // mirrors the old top nav's own rule.
            const active =
              href === "/projects" ? pathname === href || pathname.startsWith(`${href}/`) : pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={cn(ITEM_CLASS, active && ACTIVE_ITEM_CLASS)}
                title={collapsed ? label : undefined}
              >
                <Icon className="size-4 shrink-0" />
                {!collapsed && label}
              </Link>
            );
          })}
        </div>
        <div className="flex flex-col gap-1 p-3">
          <Link
            href="/collaborators"
            className={cn(ITEM_CLASS, pathname === "/collaborators" && ACTIVE_ITEM_CLASS)}
            title={collapsed ? "Collaborators" : undefined}
          >
            <Users className="size-4 shrink-0" />
            {!collapsed && "Collaborators"}
          </Link>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className={ITEM_CLASS}
            title={collapsed ? "Invite other users" : undefined}
          >
            <UserPlus className="size-4 shrink-0" />
            {!collapsed && "Invite other users"}
          </button>
        </div>
      </nav>
      <InviteUserDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </>
  );
}
