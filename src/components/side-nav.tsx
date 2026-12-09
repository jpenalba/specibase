"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Database, FolderKanban, Archive, ClipboardList, History, Users, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { InviteUserDialog } from "@/components/account/invite-user-dialog";

// Same icons as the homepage's own capability cards (src/app/page.tsx) —
// Logs has no homepage card of its own, so it gets a reasonable icon of
// its own (History) rather than reusing one of the other four.
const LINKS = [
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/database", label: "Database", icon: Database },
  { href: "/collections", label: "Collections", icon: Archive },
  { href: "/protocols", label: "Protocols", icon: ClipboardList },
  { href: "/logs", label: "Logs", icon: History },
];

const ITEM_CLASS =
  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground";
const ACTIVE_ITEM_CLASS = "bg-accent font-medium text-accent-foreground";

// The app's main section nav — a fixed, full-height rail on the right
// (see layout.tsx, which reserves this same width on the main content
// column so nothing renders underneath it) rather than the old
// top-of-page link row, so it stays in place while a page's own content
// scrolls. Collaborators and inviting someone new to Specibase live at
// its bottom, moved out of the account dropdown (see account-menu.tsx)
// since they're account-wide actions, same category as everything above
// them, not profile/settings actions.
export function SideNav() {
  const pathname = usePathname();
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <>
      <nav className="fixed inset-y-0 right-0 z-30 flex w-56 flex-col border-l border-border bg-card">
        <div className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
          {LINKS.map(({ href, label, icon: Icon }) => {
            // Exact match everywhere except Projects, where a nested route
            // (a specific project's own tabs) should still show it active —
            // mirrors the old top nav's own rule.
            const active =
              href === "/projects" ? pathname === href || pathname.startsWith(`${href}/`) : pathname === href;
            return (
              <Link key={href} href={href} className={cn(ITEM_CLASS, active && ACTIVE_ITEM_CLASS)}>
                <Icon className="size-4" />
                {label}
              </Link>
            );
          })}
        </div>
        <div className="flex flex-col gap-1 border-t border-border p-3">
          <Link
            href="/collaborators"
            className={cn(ITEM_CLASS, pathname === "/collaborators" && ACTIVE_ITEM_CLASS)}
          >
            <Users className="size-4" />
            Collaborators
          </Link>
          <button type="button" onClick={() => setInviteOpen(true)} className={ITEM_CLASS}>
            <UserPlus className="size-4" />
            Invite other users
          </button>
        </div>
      </nav>
      <InviteUserDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </>
  );
}
