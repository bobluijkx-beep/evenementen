"use client";

import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@lions/ui";
import { NAV_ITEMS } from "@/lib/nav-items";

function useSectionTitle() {
  const pathname = usePathname();
  const match = [...NAV_ITEMS]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)));
  return match?.label ?? "Lionsclub Voorschoten";
}

export function AppHeader({
  email,
  role,
  onLogout,
  menu,
}: {
  email: string;
  role: string;
  onLogout: () => Promise<void>;
  menu?: React.ReactNode;
}) {
  const title = useSectionTitle();

  return (
    <header className="flex h-16 flex-none items-center justify-between gap-2 border-b bg-card px-3 md:px-8 print:hidden">
      <div className="flex min-w-0 items-center gap-1">
        {menu}
        <h1 className="truncate text-lg font-semibold md:text-xl">{title}</h1>
      </div>
      <div className="flex items-center gap-3">
        <span className="hidden text-sm text-muted-foreground sm:inline">
          {email} ({role})
        </span>
        <form action={onLogout}>
          <Button type="submit" variant="ghost" size="sm">
            <LogOut className="size-4" />
            Uitloggen
          </Button>
        </form>
      </div>
    </header>
  );
}
