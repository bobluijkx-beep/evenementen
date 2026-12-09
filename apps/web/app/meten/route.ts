import { NextResponse, type NextRequest } from "next/server";
import { prisma, excludeFromTracking, isValidTrackingExclusionKey } from "@lions/core";
import { getClickVisitor, setVisitorCookie } from "@/lib/click-visitor";

export const dynamic = "force-dynamic";

/* Eigen apparaat uitsluiten van de klikmeting (admin → Campagnelinks → Testbezoeken). Alleen met de
 * sleutel uit de admin. Werkt per domein (cookie), dus open de link op elk apparaat en elke browser
 * waarmee je test. Uitsluiten gaat met een knop (POST): voorvertoningen/crawlers sluiten niets uit. */

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function deviceLabel(userAgent: string): string {
  const os = /iPhone/.test(userAgent)
    ? "iPhone"
    : /iPad/.test(userAgent)
      ? "iPad"
      : /Android/.test(userAgent)
        ? "Android"
        : /Windows/.test(userAgent)
          ? "Windows"
          : /Mac OS X/.test(userAgent)
            ? "Mac"
            : "Apparaat";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /CriOS|Chrome\//.test(userAgent)
      ? "Chrome"
      : /FxiOS|Firefox\//.test(userAgent)
        ? "Firefox"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "browser";
  return `${os} – ${browser}`;
}

function page(body: string): NextResponse {
  const html = `<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Klikmeting – eigen apparaat</title>
    <style>
      body { font-family: system-ui, sans-serif; max-width: 30rem; margin: 2rem auto; padding: 0 1rem; color: #1f2937; line-height: 1.5; }
      h1 { font-size: 1.3rem; color: #00338d; }
      .ok { background: #ecfdf5; border: 1px solid #10b981; border-radius: .75rem; padding: .75rem 1rem; }
      label { display: block; margin: .75rem 0; }
      input[type=text] { width: 100%; padding: .5rem; font-size: 1rem; border: 1px solid #d1d5db; border-radius: .5rem; box-sizing: border-box; }
      button { width: 100%; padding: .9rem; font-size: 1.05rem; font-weight: 700; border: 0; border-radius: .75rem; background: #ebb700; color: #000; cursor: pointer; }
      small { color: #6b7280; }
    </style>
  </head>
  <body>${body}</body>
</html>`;
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("sleutel");
  if (!(await isValidTrackingExclusionKey(key)))
    return page("<h1>Ongeldige link</h1><p>Gebruik de link uit de admin (Campagnelinks).</p>");
  const visitor = getClickVisitor(request);
  const excluded = !visitor.isNew
    ? await prisma.trackingExclusion.findUnique({ where: { value: visitor.visitorId } })
    : null;
  const label = deviceLabel(request.headers.get("user-agent") ?? "");
  const response = page(`
    <h1>Klikmeting: eigen apparaat uitsluiten</h1>
    ${
      excluded
        ? `<p class="ok">✓ Dit apparaat (${escape(excluded.label || label)}) is uitgesloten: jouw klikken op campagne- en mailinglinks tellen niet mee.</p>`
        : `<p>Klikken van dit apparaat en deze browser tellen dan niet meer mee in admin → Campagnelinks. Eerdere klikken van dit apparaat worden verwijderd.</p>`
    }
    <form method="post">
      <input type="hidden" name="sleutel" value="${escape(key!)}" />
      <label>Naam (om het later terug te vinden)<br /><input type="text" name="naam" maxlength="100" value="${escape(excluded?.label || label)}" /></label>
      <label><input type="checkbox" name="ip" /> Ook dit internetadres uitsluiten<br />
        <small>Alleen thuis of op het werk via wifi. Niet via mobiel internet: dan delen veel onbekenden hetzelfde adres en tellen hun klikken ook niet meer.</small></label>
      <button type="submit">${excluded ? "Opnieuw opslaan" : "Dit apparaat uitsluiten"}</button>
    </form>
    <p><small>Werkt per browser: test je ook in een andere browser of op een ander apparaat, open deze link daar ook.</small></p>`);
  if (visitor.isNew) setVisitorCookie(response, visitor.visitorId);
  return response;
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  if (!(await isValidTrackingExclusionKey(String(form.get("sleutel") ?? "")))) return page("<h1>Ongeldige link</h1>");
  const visitor = getClickVisitor(request);
  const label = String(form.get("naam") ?? "").trim() || deviceLabel(request.headers.get("user-agent") ?? "");
  const withIp = form.get("ip") === "on";
  const { removedClicks } = await excludeFromTracking({
    visitorId: visitor.visitorId,
    ipHash: withIp ? visitor.ipHash : undefined,
    label,
  });
  const response = page(`
    <h1>Uitgesloten</h1>
    <p class="ok">✓ ${escape(label)}${withIp ? " en dit internetadres" : ""} tellen niet meer mee in de klikmeting.${
      removedClicks > 0 ? ` ${removedClicks} eerdere klik${removedClicks === 1 ? "" : "ken"} verwijderd.` : ""
    }</p>
    <p><small>Ongedaan maken kan in admin → Campagnelinks → Testbezoeken. Je kunt dit venster sluiten.</small></p>`);
  setVisitorCookie(response, visitor.visitorId);
  return response;
}
