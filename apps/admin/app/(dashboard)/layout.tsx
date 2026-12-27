import Link from "next/link";
import {
  getCurrentUser,
  getForecastRoles,
  listUnseenMomentSnapshots,
  prisma,
  takeDueMomentSnapshots,
} from "@lions/core";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { AppNav } from "@/components/app-nav";
import { AppHeader } from "@/components/app-header";
import { MobileNav } from "@/components/mobile-nav";
import { signOut } from "../actions/auth";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await getSupabaseServerClient();
  const user = await getCurrentUser(supabase);

  if (!user) {
    return <div className="min-h-screen bg-background p-8">{children}</div>;
  }

  // Menu-items die alleen bij ticketverkoop horen (nav-items.ts) tonen zolang er een zichtbaar
  // evenement met tickets is — zet je dat op niet zichtbaar, dan verdwijnen ze vanzelf.
  const ticketEvents = await prisma.event.count({
    where: { organizationId: user.organizationId, isVisible: true, products: { some: { kind: "TICKET" } } },
  });

  // Voorspelling: verlopen bestelmomenten vastleggen (vangnet naast QStash) en meldingen tonen.
  const forecastAllowed = (await getForecastRoles(user.organizationId)).includes(user.role);
  let unseen: Awaited<ReturnType<typeof listUnseenMomentSnapshots>> = [];
  if (forecastAllowed) {
    try {
      await takeDueMomentSnapshots(user.organizationId);
      unseen = await listUnseenMomentSnapshots(user.organizationId);
    } catch (err) {
      console.error("Voorspelling: momentopnames controleren mislukt", err);
    }
  }
  const nav = { role: user.role, showTicketItems: ticketEvents > 0, forecastAllowed };

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 flex-none flex-col gap-6 bg-sidebar p-4 text-sidebar-foreground md:flex print:hidden">
        <div className="px-3 pt-2">
          <p className="text-lg font-semibold tracking-tight">Lionsclub Voorschoten</p>
        </div>
        <AppNav {...nav} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader email={user.email} role={user.role} onLogout={signOut} menu={<MobileNav {...nav} />} />
        <main className="flex-1 overflow-y-auto p-4 md:p-8 print:overflow-visible print:p-0">
          {unseen.length > 0 && (
            <Link
              href={`/voorspelling?eventId=${unseen[0].eventId}`}
              className="mb-4 block rounded-xl border border-primary bg-primary/10 px-4 py-3 text-sm print:hidden"
            >
              🔔 {unseen.length === 1 ? "Een bestelmoment is" : `${unseen.length} bestelmomenten zijn`} vastgelegd —
              bekijk de bestellijst voor de bakker.
            </Link>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
