import Link from "next/link";
import {
  prisma,
  getEventBaseUrl,
  getCampaignReport,
  CAMPAIGN_CHANNELS,
  CAMPAIGN_CHANNEL_LABELS,
  getTrackingExclusionKey,
  getWhatsappShareMessageTemplate,
  type CampaignReport,
  type CampaignReportRow,
} from "@lions/core";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, buttonVariants, cn } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { deleteCampaignLink, removeTrackingExclusion, resetLinkClicks } from "./actions";
import {
  ConfirmSubmitButton,
  CopyButton,
  CreateLinkForm,
  EditLinkForm,
  ResetEventClicksForm,
  WhatsappMessage,
  type DestinationOption,
} from "./link-forms";

export const metadata = { title: "Campagnelinks — Lionsclub Voorschoten" };

const euro = (cents: number) => `€ ${(cents / 100).toFixed(2).replace(".", ",")}`;
const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
const dateLabel = (d: Date | null) =>
  d ? d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", timeZone: "UTC" }) : "";

/** Campagnelinks per kanaal en bericht (met QR-code), en het overzicht waar de bestellingen vandaan komen. */
export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR", "FINANCE"]);
  const canEdit = actor.role === "ADMIN" || actor.role === "EDITOR";
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  const [links, products, report, exclusions, whatsappTemplate] = await Promise.all([
    prisma.campaignLink.findMany({
      where: { eventId: event.id },
      orderBy: [{ postedOn: "asc" }, { createdAt: "asc" }],
      include: { _count: { select: { orders: { where: { status: "PAID", isVisible: true } } } } },
    }),
    prisma.product.findMany({
      where: { eventId: event.id, isActive: true, availableOnline: true, kind: { not: "DONATION" } },
      orderBy: [{ kind: "asc" }, { priceCents: "asc" }],
      select: { id: true, name: true },
    }),
    getCampaignReport(event.id),
    prisma.trackingExclusion.findMany({ orderBy: { createdAt: "asc" } }),
    getWhatsappShareMessageTemplate(event.organizationId),
  ]);
  // Standaardbericht voor de WhatsApp-knop: het algemene bericht uit Instellingen, met deze link erin.
  const defaultWhatsapp = (url: string) =>
    whatsappTemplate.replaceAll("{{event_naam}}", event.name).replaceAll("{{ticketlink}}", url);
  const uniqueByLink = new Map(
    report.groups.flatMap((g) => g.rows).flatMap((r) => (r.linkId ? [[r.linkId, r.uniqueClicks ?? 0] as const] : [])),
  );
  const baseUrl = getEventBaseUrl(event);
  // Uitsluitpagina op het domein van de website (cookie per domein), zie apps/web/app/meten/route.ts.
  const excludeUrl = `${baseUrl}/meten?sleutel=${await getTrackingExclusionKey(event.organizationId)}`;
  const destinations: DestinationOption[] = [
    { value: "/producten", label: "Webshop (alle producten)" },
    { value: "/", label: "Homepage" },
    ...products.map((p) => ({ value: `/producten/${p.id}`, label: `Product: ${p.name}` })),
  ];
  const destinationLabel = (value: string) => destinations.find((d) => d.value === value)?.label ?? value;

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/campagnes" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Geef elk bericht (Instagram, Facebook, nieuwsbrief, flyer …) een eigen link of QR-code. Elke klik wordt
          geteld, en apart het aantal unieke klikken (meerdere klikken van hetzelfde apparaat of internetadres tellen
          als één; gemeten vanaf 9 december). Een bestelling daarna wordt aan die link gekoppeld (30 dagen, de laatst
          aangeklikte link telt). Mailings uit de eigen nieuwsbrieffunctie (admin → Mailings) tellen vanzelf mee: elke
          link naar de eigen website in de mailing wordt bij het versturen een meetlink (kliks geteld vanaf 3 december).
          Bestellingen zonder link staan onder &quot;Zonder campagnelink&quot;, zo goed mogelijk naar herkomst.
        </p>
        <Link
          href={`/campagnes/export?eventId=${event.id}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          prefetch={false}
        >
          Overzicht downloaden (Excel/CSV)
        </Link>
      </div>

      {canEdit && (
        <Card>
          <CardHeader>
            <CardTitle>Nieuwe link</CardTitle>
          </CardHeader>
          <CardContent>
            <CreateLinkForm eventId={event.id} destinations={destinations} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Links</CardTitle>
          <p className="text-sm text-muted-foreground">
            Tip voor Instagram: in een gewone post is een link niet klikbaar. Gebruik een aparte link voor de bio
            (&quot;link in bio&quot;) en voor de linksticker in een story, of zet de QR-code in de afbeelding.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {links.length === 0 && <p className="text-sm text-muted-foreground">Nog geen links.</p>}
          {CAMPAIGN_CHANNELS.filter((c) => links.some((l) => l.channel === c)).map((channel) => (
            <div key={channel} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{CAMPAIGN_CHANNEL_LABELS[channel]}</h3>
              {links
                .filter((l) => l.channel === channel)
                .map((l) => {
                  const url = `${baseUrl}/k/${l.code}`;
                  return (
                    <div key={l.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="font-medium">
                            {l.name}
                            {l.postedOn && (
                              <span className="ml-2 text-sm font-normal text-muted-foreground">
                                {dateLabel(l.postedOn)}
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-xs break-all text-muted-foreground">{url}</span>
                          <span className="text-xs text-muted-foreground">
                            Gaat naar: {destinationLabel(l.destination)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">
                            {l.clickCount} klikken · {uniqueByLink.get(l.id) ?? 0} uniek
                          </Badge>
                          <Badge variant="secondary">{l._count.orders} bestellingen</Badge>
                          <CopyButton text={url} />
                          <a
                            href={`/campagnes/qr/${l.id}?format=png`}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            QR (PNG)
                          </a>
                          <a
                            href={`/campagnes/qr/${l.id}?format=svg`}
                            className={buttonVariants({ variant: "ghost", size: "sm" })}
                            title="Voor drukwerk: scherp op elk formaat"
                          >
                            QR (SVG)
                          </a>
                        </div>
                      </div>
                      {l.channel === "WHATSAPP" && (
                        <details>
                          <summary className="cursor-pointer text-sm text-muted-foreground">
                            WhatsApp-bericht{l.whatsappMessage ? " (eigen tekst)" : ""}
                          </summary>
                          <div className="mt-2">
                            <WhatsappMessage
                              linkId={l.id}
                              url={url}
                              savedMessage={l.whatsappMessage}
                              defaultMessage={defaultWhatsapp(url)}
                              canEdit={canEdit}
                            />
                          </div>
                        </details>
                      )}
                      {canEdit && (
                        <details>
                          <summary className="cursor-pointer text-sm text-muted-foreground">Bewerken</summary>
                          <div className="mt-2 flex flex-col gap-2">
                            <EditLinkForm
                              linkId={l.id}
                              destinations={destinations}
                              defaults={{
                                channel: l.channel,
                                name: l.name,
                                postedOn: isoDate(l.postedOn),
                                destination: l.destination,
                              }}
                            />
                            {l.clickCount > 0 && (
                              <form action={resetLinkClicks}>
                                <input type="hidden" name="linkId" value={l.id} />
                                <ConfirmSubmitButton
                                  label="Klikken op nul zetten"
                                  variant="ghost"
                                  question={`De ${l.clickCount} klikken van "${l.name}" wissen (bv. na het testen)? Bestellingen blijven staan.`}
                                />
                              </form>
                            )}
                            {l._count.orders === 0 && (
                              <form action={deleteCampaignLink}>
                                <input type="hidden" name="linkId" value={l.id} />
                                <Button type="submit" variant="ghost" size="sm" className="text-destructive">
                                  Link verwijderen
                                </Button>
                              </form>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
        </CardContent>
      </Card>

      {canEdit && (
        <Card>
          <CardHeader>
            <CardTitle>Testbezoeken</CardTitle>
            <p className="text-sm text-muted-foreground">
              Sluit je eigen telefoon, tablet en computer uit, dan tellen jouw (test)klikken niet mee. Open de link
              hieronder op elk apparaat en in elke browser waarmee je test, en tik daar op &quot;Dit apparaat
              uitsluiten&quot;. Eerdere klikken van dat apparaat worden dan ook verwijderd. Stuur de link niet rond.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs break-all text-muted-foreground">{excludeUrl}</span>
              <CopyButton text={excludeUrl} />
              <a
                href={excludeUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Dit apparaat uitsluiten
              </a>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">Uitgesloten</p>
              {exclusions.length === 0 && <p className="text-sm text-muted-foreground">Nog niets uitgesloten.</p>}
              {exclusions.map((x) => (
                <div
                  key={x.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-1.5 last:border-0"
                >
                  <span className="text-sm">
                    {x.kind === "IP" ? "Internetadres" : "Apparaat"}: {x.label || "(zonder naam)"}
                    <span className="ml-2 text-xs text-muted-foreground">
                      sinds{" "}
                      {x.createdAt.toLocaleDateString("nl-NL", {
                        day: "numeric",
                        month: "short",
                        timeZone: "Europe/Amsterdam",
                      })}
                    </span>
                  </span>
                  <form action={removeTrackingExclusion}>
                    <input type="hidden" name="exclusionId" value={x.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      Weer meetellen
                    </Button>
                  </form>
                </div>
              ))}
            </div>
            <div className="border-t border-border pt-3">
              <ResetEventClicksForm eventId={event.id} eventName={event.name} />
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Resultaten</CardTitle>
          <p className="text-sm text-muted-foreground">
            Alleen betaalde bestellingen. Let op: klikt iemand op de telefoon en bestelt diegene later op een ander
            apparaat, dan telt dat als &quot;Rechtstreeks&quot; — de cijfers zijn een goede indicatie, geen exacte
            telling.
          </p>
        </CardHeader>
        <CardContent>
          <ReportTable report={report} />
        </CardContent>
      </Card>
    </div>
  );
}

function ReportTable({ report }: { report: CampaignReport }) {
  const cells = (row: CampaignReportRow, strong = false) => (
    <>
      <td className="py-1.5 pr-3 text-right tabular-nums">{row.clicks ?? "–"}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums">{row.uniqueClicks ?? "–"}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums">{row.orders}</td>
      <td className={cn("py-1.5 pr-3 text-right tabular-nums whitespace-nowrap", strong && "font-semibold")}>
        {euro(row.totalCents)}
      </td>
      <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">{euro(row.donationCents)}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">
        {row.uniqueClicks ? euro(Math.round(row.totalCents / row.uniqueClicks)) : "–"}
      </td>
      {report.products.map((p) => (
        <td key={p.id} className="py-1.5 pr-3 text-right tabular-nums">
          {row.quantities[p.id] ?? 0}
        </td>
      ))}
    </>
  );
  const totalRow = (row: CampaignReportRow, className?: string) => (
    <tr key={row.key} className={cn("border-t border-border font-semibold", className)}>
      <td className="py-1.5 pr-3" colSpan={2}>
        {row.label}
      </td>
      {cells(row, true)}
    </tr>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Bericht / herkomst</th>
            <th className="py-2 pr-3 font-medium">Datum</th>
            <th className="py-2 pr-3 text-right font-medium">Klikken</th>
            <th className="py-2 pr-3 text-right font-medium">Uniek</th>
            <th className="py-2 pr-3 text-right font-medium">Bestellingen</th>
            <th className="py-2 pr-3 text-right font-medium">Omzet</th>
            <th className="py-2 pr-3 text-right font-medium">Waarvan donaties</th>
            <th className="py-2 pr-3 text-right font-medium" title="Omzet gedeeld door het aantal unieke klikken">
              Omzet per unieke klik
            </th>
            {report.products.map((p) => (
              <th key={p.id} className="py-2 pr-3 text-right font-medium">
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.groups.map((group) => (
            <GroupRows key={group.key} label={group.label}>
              {group.rows.map((row) => (
                <tr key={row.key} className="border-t border-border/50">
                  <td className="py-1.5 pr-3">{row.label}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">{row.detail ?? ""}</td>
                  {cells(row)}
                </tr>
              ))}
              {totalRow(group.total, "bg-muted/30")}
            </GroupRows>
          ))}
          {report.groups.length === 0 && (
            <tr>
              <td colSpan={9} className="py-3 text-muted-foreground">
                Nog geen betaalde bestellingen.
              </td>
            </tr>
          )}
          {totalRow(report.onlineTotal, "border-t-2")}
          {totalRow(report.stall)}
          {totalRow(report.grandTotal, "border-t-2 bg-muted/50")}
        </tbody>
      </table>
    </div>
  );
}

function GroupRows({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={99} className="pt-4 pb-1 text-xs font-semibold tracking-wide text-primary uppercase">
          {label}
        </td>
      </tr>
      {children}
    </>
  );
}
