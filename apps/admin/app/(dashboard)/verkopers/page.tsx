import Link from "next/link";
import { listMollieTerminals, prisma, staffLoginUrl } from "@lions/core";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea, buttonVariants } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { CopyButton } from "../campagnes/link-forms";
import { eventDays } from "@/lib/event-days";
import { addStaff, saveDefaultTerminalAction } from "./actions";
import { loadDefaultTerminal } from "@/lib/pos-default-terminal";
import { StaffSettingsDialog } from "./staff-settings-dialog";

/** Verkopers van een evenement: elk een persoonlijke QR-code waarmee de scanner-app (scannen +
 * kraamverkoop) op hun naam opent, zonder account. */
export default async function SellersPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  const staff = await prisma.stallStaff.findMany({
    where: { eventId: event.id },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { _count: { select: { sales: { where: { voidedAt: null } } } } },
  });
  const days = eventDays(event);
  // Gekoppelde Tap to Pay-telefoons bij Mollie (voor de pinkoppeling per verkoper).
  let terminalsError: string | null = null;
  const mollieTerminals = await listMollieTerminals(event.organizationId).catch((e: unknown) => {
    terminalsError = e instanceof Error ? e.message.slice(0, 160) : "onbekende fout";
    return [];
  });
  // Een terminal mag door meer verkopers gedeeld worden (bv. de Tap-terminal); toon wie hem al gebruikt.
  // Soort terminal per id: de Tap-terminal (merk Tap) of een eigen telefoon met de app Tap to Pay.
  const terminalKind = new Map(mollieTerminals.map((t) => [t.id, t.brand === "Tap" ? "tap" : "phone"] as const));
  const defaultTerminal = await loadDefaultTerminal(event.organizationId, event.id);
  const withoutTerminal = staff.filter((s) => !s.posTerminalId).length;
  const usedBy = new Map<string, string[]>();
  for (const s of staff)
    if (s.posTerminalId) usedBy.set(s.posTerminalId, [...(usedBy.get(s.posTerminalId) ?? []), s.name]);
  const terminals = mollieTerminals
    .filter((t) => t.status === "active")
    .map((t) => ({
      id: t.id,
      label: `${t.description || "Zonder naam"} (${t.id.slice(0, 9)}…, ${t.createdAt.slice(0, 10)})${
        usedBy.has(t.id)
          ? ` — ook gekozen door ${usedBy.get(t.id)!.length <= 3 ? usedBy.get(t.id)!.join(", ") : `${usedBy.get(t.id)!.length} verkopers`}`
          : ""
      }`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "nl"));
  const active = staff.filter((s) => s.isActive);
  const unplanned = active.filter((s) => !s.days.some((d) => days.some((x) => x.value === d))).length;
  const qrBase = `/verkopers-qr/${event.id}`;

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/verkopers" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Verkopers van {event.name}. Iedere verkoper opent de app met zijn eigen QR-code; elke verkoop en scan staat op
          zijn naam.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>QR-lijsten afdrukken</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {days.map((d) => {
              const n = active.filter((s) => s.days.includes(d.value)).length;
              return (
                <Link
                  key={d.value}
                  href={`${qrBase}?day=${d.value}`}
                  target="_blank"
                  className={buttonVariants({ size: "sm" })}
                >
                  {d.label} ({n})
                </Link>
              );
            })}
            <Link href={qrBase} target="_blank" className={buttonVariants({ size: "sm", variant: "outline" })}>
              Alle actieve verkopers ({active.length})
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">
            Per dag staan alleen de actieve verkopers die op die dag zijn ingedeeld (via Instellingen bij de verkoper).
            {unplanned > 0 ? ` Nog niet ingedeeld: ${unplanned} ${unplanned === 1 ? "verkoper" : "verkopers"}.` : ""}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-2 p-4">
          {staff.map((s) => {
            // Zelfde link als in de QR-code: opent de scanner-app op naam van deze verkoper.
            const loginUrl = staffLoginUrl(s.token);
            return (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2 last:border-0"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{s.name}</span>
                    {!s.isActive && <Badge variant="secondary">Uitgezet</Badge>}
                    {s.canManageCash && <Badge>Kasbeheer</Badge>}
                    {s.posTerminalId &&
                      (terminalKind.get(s.posTerminalId) === "tap" ? (
                        <Badge className="border-transparent bg-sky-600 text-white">Tap-terminal</Badge>
                      ) : terminalKind.get(s.posTerminalId) === "phone" ? (
                        <Badge className="border-transparent bg-violet-600 text-white">Eigen telefoon</Badge>
                      ) : (
                        <Badge variant="outline">Terminal onbekend</Badge>
                      ))}
                    {s.usePosTerminal && s.posTerminalId && <Badge variant="secondary">Pin gekoppeld</Badge>}
                    {s.days
                      .filter((d) => days.some((x) => x.value === d))
                      .map((d) => (
                        <Badge key={d} variant="outline">
                          {days.find((x) => x.value === d)!.short}
                        </Badge>
                      ))}
                    {s.isActive && days.length > 0 && !s.days.some((d) => days.some((x) => x.value === d)) && (
                      <span className="text-xs text-amber-700">nog geen dag</span>
                    )}
                    <span className="text-xs text-muted-foreground">{s._count.sales} kraamverkopen</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <a
                      href={loginUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate font-mono text-xs text-primary underline-offset-2 hover:underline"
                      title="Link van de QR-code (persoonlijk: niet openbaar delen)"
                    >
                      {loginUrl}
                    </a>
                    <CopyButton text={loginUrl} />
                  </div>
                </div>
                <StaffSettingsDialog
                  staff={{
                    id: s.id,
                    name: s.name,
                    isActive: s.isActive,
                    days: s.days,
                    sales: s._count.sales,
                    canManageCash: s.canManageCash,
                    usePosTerminal: s.usePosTerminal,
                    posTerminalId: s.posTerminalId,
                  }}
                  days={days}
                  terminals={terminals}
                  terminalsError={terminalsError}
                />
              </div>
            );
          })}
          {staff.length === 0 && <p className="text-sm text-muted-foreground">Nog geen verkopers.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Standaard terminal (pinkoppeling)</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={saveDefaultTerminalAction} className="flex max-w-xl flex-col gap-3 text-sm">
            <input type="hidden" name="eventId" value={event.id} />
            <p className="text-muted-foreground">
              Nieuwe verkopers krijgen deze telefoon of Tap-terminal vast ingevuld. De pinkoppeling zelf blijft uit tot
              je hem per verkoper aanzet bij Instellingen.
            </p>
            <select
              name="terminalId"
              defaultValue={defaultTerminal ?? ""}
              className="h-9 rounded-md border border-input bg-background px-2"
            >
              <option value="">— geen —</option>
              {terminals.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            {withoutTerminal > 0 && (
              <label className="flex items-center gap-2">
                <input type="checkbox" name="applyExisting" value="1" />
                Ook invullen bij de {withoutTerminal} bestaande verkoper{withoutTerminal === 1 ? "" : "s"} zonder
                terminal
              </label>
            )}
            <Button type="submit" size="sm" className="w-fit">
              Opslaan
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verkopers toevoegen</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={addStaff} className="flex flex-col gap-3">
            <input type="hidden" name="eventId" value={event.id} />
            <Textarea name="names" rows={4} placeholder={"Eén naam per regel, bv.\nJan\nPetra"} className="max-w-md" />
            <Button type="submit" className="w-fit">
              Toevoegen
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
