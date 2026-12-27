"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import type { UserRole } from "@lions/db";
import { AppNav } from "./app-nav";

/** Menu voor smalle schermen (telefoon): de zijbalk is daar verborgen. */
export function MobileNav(props: { role: UserRole; showTicketItems: boolean; forecastAllowed: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden print:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Menu sluiten" : "Menu openen"}
        className="flex size-10 items-center justify-center rounded-full hover:bg-muted"
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {open && (
        <div className="fixed inset-x-0 top-16 bottom-0 z-50 overflow-y-auto bg-sidebar p-4 text-sidebar-foreground">
          <AppNav {...props} onNavigate={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
