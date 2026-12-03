"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Store } from "lucide-react";
import { formatTimeLeft } from "@lions/core/utils/online-orders";
import { ClosedMessage } from "./closed-message";

/** Balk onder de kopregel op elke pagina van het evenement:
 * - online bestellen gesloten: het ingestelde bericht (bv. "… de kraam is wel open t/m …");
 * - nog open, met sluitingstijd en aftelklok aan: "Online bestellen is nog 3 dagen en 5 uur mogelijk".
 * De aftelklok loopt in de browser mee; op het sluitmoment ververst de pagina zichzelf, zodat de
 * bestelknoppen verdwijnen en het gesloten-bericht verschijnt. */
export function OnlineOrdersNotice({
  closeAt,
  closed,
  closedMessage,
  showCountdown,
  countdownStartsAt = null,
}: {
  closeAt: string | null;
  closed: boolean;
  closedMessage: string;
  showCountdown: boolean;
  /** Aftelklok pas tonen vanaf dit moment (admin → Evenementen); null = meteen. */
  countdownStartsAt?: string | null;
}) {
  const router = useRouter();
  // Pas na het laden in de browser rekenen (geen verschil tussen server- en browsertijd bij hydratie).
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (closed || !closeAt) return;
    const closeMs = new Date(closeAt).getTime();
    setNow(Date.now());
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= closeMs) {
        clearInterval(timer);
        router.refresh();
      }
    }, 30_000);
    // Precies op het sluitmoment verversen (als dat binnen een dag valt), niet pas bij de volgende tik.
    const untilClose = closeMs - Date.now();
    const exact =
      untilClose > 0 && untilClose < 86_400_000 ? setTimeout(() => router.refresh(), untilClose + 500) : null;
    return () => {
      clearInterval(timer);
      if (exact) clearTimeout(exact);
    };
  }, [closed, closeAt, router]);

  if (closed) {
    return (
      <div className="bg-amber-300 px-4 py-3 text-center text-sm font-semibold text-neutral-900 sm:text-base">
        <span className="inline-flex items-center gap-2">
          <Store aria-hidden className="size-5 shrink-0" />
          <span className="text-balance">
            <ClosedMessage text={closedMessage} />
          </span>
        </span>
      </div>
    );
  }

  if (!closeAt || !showCountdown || now === null) return null;
  if (countdownStartsAt && now < new Date(countdownStartsAt).getTime()) return null;
  const left = new Date(closeAt).getTime() - now;
  if (left <= 0) return null;

  return (
    <div className="bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground">
      <span className="inline-flex items-center gap-2">
        <Clock aria-hidden className="size-4 shrink-0" />
        Online bestellen is nog {formatTimeLeft(left)} mogelijk
      </span>
    </div>
  );
}
