"use client";

import { useState } from "react";
import { CurrentUser } from "@/lib/current-user";
import { cn } from "@/lib/utils";
import { NavBar } from "@/components/nav-bar";
import { SideNav } from "@/components/side-nav";

const COLLAPSE_STORAGE_KEY = "specibase.sidenav-collapsed";

// Reads synchronously in useState's lazy initializer rather than an
// effect (an effect that just turns around and calls setState on mount
// causes exactly the cascading extra render that's meant to avoid) —
// server-rendered HTML always starts expanded (no `window` to read
// localStorage from yet), and a visitor who'd actually collapsed it sees
// one corrected re-render right after hydration, same tradeoff
// THEME_INIT_SCRIPT's own data-theme attribute already makes for the
// same reason.
function readStoredCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(COLLAPSE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

// Owns the one piece of state SideNav's width and the main content
// column's left margin both need to stay in sync (collapsed or not) —
// layout.tsx itself is a server component and can't hold that state, so
// everything that depends on it lives together in this one client
// component instead of being split across a server/client boundary.
export function AppShell({
  user,
  children,
}: {
  user: CurrentUser | null;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(readStoredCollapsed);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_STORAGE_KEY, String(next));
      } catch {
        // Not persisted this time, but the toggle itself still works.
      }
      return next;
    });
  }

  return (
    <>
      {user && <SideNav collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />}
      <div
        className={cn(
          "flex min-h-full flex-1 flex-col",
          user && (collapsed ? "md:ml-16" : "md:ml-56")
        )}
      >
        <NavBar user={user} />
        {children}
      </div>
    </>
  );
}
