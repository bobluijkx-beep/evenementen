"use client";

import { useEffect, useRef, useState } from "react";
import QrScanner from "qr-scanner";
import { Card } from "@lions/ui";
import { submitScan, flushQueue, getQueueCount, type CheckinResult } from "@/lib/offline-queue";

type Feedback = {
  kind: "ok" | "warn" | "error";
  message: string;
  detail?: string;
  extraItems?: { productName: string; quantity: number }[];
  /** Afhaalbewijs: wat er meegegeven moet worden (groot in beeld). */
  items?: { productName: string; quantity: number }[];
} | null;

// qr-scanner tekent zelf twee overlay-SVG's rond de camerabeeld (de vier hoekjes rond het
// scangebied + een strakke omtrek zodra er een code herkend wordt), allebei standaard in
// zijn eigen geel (#e9b213) — inline op het element gezet, dus alleen via .style
// overschrijfbaar, geen CSS-klasse. RING_COLORS hertekent die kleur naar de status die de
// gebruiker al als tekst/geluid krijgt, zodat "klaar" ook zíchtbaar is i.p.v. dat het geel
// blijft staan terwijl er intern al lang een resultaat binnen is.
const RING_IDLE_COLOR = "#e9b213";
const RING_COLORS: Record<"processing" | "ok" | "warn" | "error", string> = {
  processing: "#9ca3af",
  ok: "#16a34a",
  warn: "#f59e0b",
  error: "#ef4444",
};

function setRingColor(container: HTMLElement | null, color: string) {
  if (!container) return;
  for (const selector of [".scan-region-highlight-svg", ".code-outline-highlight"]) {
    const el = container.querySelector<SVGElement>(selector);
    if (el) el.style.stroke = color;
  }
}

function playTone(frequency: number, durationMs: number) {
  try {
    const AudioCtx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    oscillator.frequency.value = frequency;
    oscillator.connect(ctx.destination);
    oscillator.start();
    setTimeout(() => {
      oscillator.stop();
      void ctx.close();
    }, durationMs);
  } catch {
    // geluid is een bonus, geen kritiek pad — camera-feedback blijft zichtbaar werken
  }
}

function describeResult(result: CheckinResult): Feedback {
  switch (result.status) {
    case "picked_up":
      return {
        kind: "ok",
        message: result.pickup?.deliveryAddress ? "Bezorgd" : "Bestelling meegeven",
        detail: result.pickup
          ? `${result.pickup.buyerName} — bestelling ${result.pickup.orderNumber}${
              result.pickup.deliveryAddress ? ` — ${result.pickup.deliveryAddress}` : ""
            }${result.pickup.slot ? ` — tijdslot ${result.pickup.slot}` : ""}`
          : undefined,
        items: result.pickup?.items,
      };
    case "already_picked_up":
      return {
        kind: "warn",
        message: result.pickup?.deliveryAddress ? "Al bezorgd" : "Al afgehaald",
        detail: result.pickup
          ? `${result.pickup.buyerName} — ${
              result.pickup.pickedUpAt
                ? new Date(result.pickup.pickedUpAt).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" })
                : ""
            }${result.pickup.pickedUpBy ? ` door ${result.pickup.pickedUpBy}` : ""}`
          : undefined,
        items: result.pickup?.items,
      };
    case "not_paid":
      return { kind: "error", message: "Bestelling is niet betaald" };
    case "ok":
      return {
        kind: "ok",
        message: "Toegang verleend — ticket kan weg",
        detail: result.ticket ? `${result.ticket.buyerName} — ${result.ticket.ticketTypeName}` : undefined,
        extraItems: result.ticket?.extraItems,
      };
    case "already_checked_in":
      return {
        kind: "warn",
        message: "Al ingecheckt",
        detail: result.ticket ? `${result.ticket.buyerName} — ${result.ticket.ticketTypeName}` : undefined,
        extraItems: result.ticket?.extraItems,
      };
    case "cancelled":
      return { kind: "error", message: "Ticket geannuleerd" };
    case "no_access":
      return { kind: "error", message: "Geen toegang tot dit evenement" };
    case "queued":
      return { kind: "warn", message: "Offline — scan opgeslagen" };
    case "invalid":
    default:
      return { kind: "error", message: "Ongeldig ticket" };
  }
}

export function ScannerClient() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayContainerRef = useRef<HTMLElement | null>(null);
  const lastTokenRef = useRef<{ token: string; at: number } | null>(null);
  // Bewaart de eindconclusie per ticket voor deze sessie (ok/al ingecheckt/geannuleerd)
  // — niet alleen dát het gezien is. Zolang een ticket na een geslaagde check-in nog in
  // beeld blijft (de deurbemanning heeft het nog niet weggehaald), wordt zo dezelfde
  // uitkomst opnieuw getoond in plaats van de server opnieuw te bevragen, die dan
  // onvermijdelijk "Al ingecheckt" terug zou geven over een net gelukte scan.
  const sessionResultsRef = useRef<Map<string, Feedback>>(new Map());
  const busyRef = useRef(false);
  const resetRingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [feedback, setFeedback] = useState<Feedback>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);

  // Zet het resultaat op het scherm + de ring, en laat de ring na een paar seconden vanzelf
  // teruggaan naar geel. Gedeeld door zowel een vers serverresultaat als een herhaalde
  // detectie van een al verwerkt ticket (zie hieronder) — in beide gevallen dezelfde
  // zichtbare bevestiging.
  function showResult(described: Feedback) {
    setFeedback(described);
    if (resetRingTimeoutRef.current) clearTimeout(resetRingTimeoutRef.current);
    if (described) {
      setRingColor(overlayContainerRef.current, RING_COLORS[described.kind]);
      resetRingTimeoutRef.current = setTimeout(() => {
        setRingColor(overlayContainerRef.current, RING_IDLE_COLOR);
      }, 2000);
    }
  }

  async function handleDecoded(qrToken: string) {
    if (busyRef.current) return;

    const cached = sessionResultsRef.current.get(qrToken);
    if (cached) {
      // Geen nieuwe scan — hetzelfde ticket staat vermoedelijk nog gewoon in beeld. Toon
      // opnieuw dezelfde, al bekende uitkomst i.p.v. de server te bevragen (en zo de ring
      // "actief" te houden zolang het ticket niet is weggehaald).
      showResult(cached);
      return;
    }

    const now = Date.now();
    if (lastTokenRef.current?.token === qrToken && now - lastTokenRef.current.at < 3000) return;
    lastTokenRef.current = { token: qrToken, at: now };
    busyRef.current = true;

    if (resetRingTimeoutRef.current) clearTimeout(resetRingTimeoutRef.current);
    setRingColor(overlayContainerRef.current, RING_COLORS.processing);

    try {
      const device = navigator.userAgent.slice(0, 80);
      const result = await submitScan(qrToken, device);
      const described = describeResult(result);

      // Alleen duurzame uitkomsten cachen: die veranderen niet meer terwijl het ticket in
      // beeld blijft. "queued"/"invalid"/"no_access" blijven vers opgevraagd (offline-
      // status of toegang kan tussentijds veranderen).
      if (
        result.status === "ok" ||
        result.status === "already_checked_in" ||
        result.status === "cancelled" ||
        result.status === "picked_up" ||
        result.status === "already_picked_up"
      ) {
        sessionResultsRef.current.set(qrToken, described);
      }
      if (result.status === "queued") {
        setPendingCount(await getQueueCount());
      }

      showResult(described);
      if (described?.kind === "ok") playTone(880, 150);
      else if (described?.kind === "warn") playTone(440, 200);
      else playTone(200, 300);
    } finally {
      busyRef.current = false;
    }
  }

  useEffect(() => {
    if (!videoRef.current) return;

    const scanner = new QrScanner(videoRef.current, (result) => void handleDecoded(result.data), {
      highlightScanRegion: true,
      highlightCodeOutline: true,
    });
    // qr-scanner voegt de overlay-elementen synchroon in de constructor toe, direct na
    // het <video>-element — vandaar meteen na aanmaken opslaan, niet pas na start().
    overlayContainerRef.current = videoRef.current.parentElement;

    scanner
      .start()
      .catch((err) => setFeedback({ kind: "error", message: "Camera niet beschikbaar", detail: String(err) }));

    return () => {
      if (resetRingTimeoutRef.current) clearTimeout(resetRingTimeoutRef.current);
      scanner.stop();
      scanner.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    getQueueCount().then(setPendingCount);

    async function trySync() {
      await flushQueue();
      setPendingCount(await getQueueCount());
    }

    window.addEventListener("online", trySync);
    const interval = setInterval(trySync, 15000);
    return () => {
      window.removeEventListener("online", trySync);
      clearInterval(interval);
    };
  }, []);

  const feedbackClasses =
    feedback?.kind === "ok"
      ? "border-primary text-primary bg-primary/5"
      : feedback?.kind === "warn"
        ? "border-amber-500 text-amber-600 bg-amber-500/5"
        : feedback?.kind === "error"
          ? "border-destructive text-destructive bg-destructive/5"
          : "border-border text-muted-foreground";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {!isOnline && (
        <p className="shrink-0 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Offline — scans worden lokaal opgeslagen en later gesynchroniseerd.
        </p>
      )}
      {pendingCount > 0 && (
        <p className="shrink-0 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-600">
          {pendingCount} scan(s) wachten op synchronisatie.
        </p>
      )}

      {/* De camera vult de ruimte die overblijft (object-cover: bijgesneden, niet uitgerekt; qr-scanner houdt
          daar zelf rekening mee bij het scangebied). */}
      <Card className="relative min-h-40 flex-1 overflow-hidden p-0">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video ref={videoRef} className="absolute inset-0 size-full rounded-xl object-cover" muted playsInline />
      </Card>

      <div
        className={`max-h-[45%] min-h-20 shrink-0 overflow-y-auto rounded-xl border-2 p-3 text-center ${feedbackClasses}`}
      >
        {feedback ? (
          <>
            <div className="text-xl font-bold">{feedback.message}</div>
            {feedback.detail && <div className="text-sm">{feedback.detail}</div>}
            {feedback.items && feedback.items.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1 text-left text-lg font-semibold">
                {feedback.items.map((item) => (
                  <li key={item.productName}>
                    {item.quantity}x {item.productName}
                  </li>
                ))}
              </ul>
            )}
            {feedback.extraItems && feedback.extraItems.length > 0 && (
              <div className="mt-2 text-sm font-medium">
                Ook gekocht: {feedback.extraItems.map((item) => `${item.quantity}x ${item.productName}`).join(", ")}
              </div>
            )}
          </>
        ) : (
          <div className="text-sm">Richt de camera op een ticket- of afhaal-QR-code.</div>
        )}
      </div>
    </div>
  );
}
