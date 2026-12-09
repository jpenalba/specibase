"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, Users, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { InviteUserDialog } from "@/components/account/invite-user-dialog";
import { LINKS, ITEM_CLASS, ACTIVE_ITEM_CLASS } from "./side-nav";

// SideNav's mobile equivalent — below the `md` breakpoint that fixed
// rail is hidden entirely (see its own comment), and this dropdown,
// opened from a hamburger button in the top bar, takes its place: the
// same links, just collapsed out of the way until tapped open instead
// of permanently on screen. Rendered by nav-bar.tsx, which gives its own
// <nav> `relative` positioning so this panel's `absolute` can anchor to
// it and span the full page width underneath the top bar.
export function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  function close() {
    setOpen(false);
  }

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 flex flex-col gap-1 border-b border-border bg-sidebar p-3 shadow-md">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/projects" ? pathname === href || pathname.startsWith(`${href}/`) : pathname === href;
            return (
              <Link
                key={href}
                href={href}
                onClick={close}
                className={cn(ITEM_CLASS, active && ACTIVE_ITEM_CLASS)}
              >
                <Icon className="size-4 shrink-0" />
                {label}
              </Link>
            );
          })}
          <Link
            href="/collaborators"
            onClick={close}
            className={cn(ITEM_CLASS, pathname === "/collaborators" && ACTIVE_ITEM_CLASS)}
          >
            <Users className="size-4 shrink-0" />
            Collaborators
          </Link>
          <button
            type="button"
            onClick={() => {
              close();
              setInviteOpen(true);
            }}
            className={ITEM_CLASS}
          >
            <UserPlus className="size-4 shrink-0" />
            Invite other users
          </button>
        </div>
      )}
      <InviteUserDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}
