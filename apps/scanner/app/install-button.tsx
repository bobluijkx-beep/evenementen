"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";

/* "Zet op beginscherm": de app als losse app op de telefoon (volledig scherm, zonder adresbalk).
 * Android/Chrome: de echte installatievraag (beforeinstallprompt). iPhone/iPad: dat kan een website niet
 * zelf, dus een korte uitleg (Deel-knop → Zet op beginscherm). Verborgen als de app al zo geopend is. */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallButton({ staffCode }: { staffCode: string | null }) {
  const [standalone, setStandalone] = useState(true);
  const [isIos, setIsIos] = useState(false);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true);
    setIsIos(/iPhone|iPad|iPod/.test(nav.userAgent) || (nav.userAgent.includes("Macintosh") && nav.maxTouchPoints > 1));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => setStandalone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (standalone) return null;

  async function install() {
    // De beginscherm-app start op het huidige adres (iPhone) of het startadres uit het manifest; met de
    // verkoperscode erin opent hij meteen op naam van de verkoper.
    if (staffCode && new URL(window.location.href).searchParams.get("m") !== staffCode) {
      window.history.replaceState(null, "", `/?m=${encodeURIComponent(staffCode)}`);
    }
    if (promptEvent) {
      await promptEvent.prompt();
      setPromptEvent(null);
      return;
    }
    setShowHelp((v) => !v);
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <button
        type="button"
        onClick={() => void install()}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-secondary px-4 py-3 font-semibold active:scale-[0.99]"
      >
        <Smartphone aria-hidden className="size-5" />
        Zet op beginscherm
      </button>
      {showHelp && (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          {isIos ? (
            <>
              <li>
                Tik op de <strong>Deel-knop</strong> (vierkantje met pijl omhoog), in Safari onderaan of naast de
                adresbalk.
              </li>
              <li>
                Scroll en kies <strong>Zet op beginscherm</strong>.
              </li>
              <li>
                Tik op <strong>Voeg toe</strong>. Open de kraam-app voortaan via het icoon op het beginscherm.
              </li>
            </>
          ) : (
            <>
              <li>Open het menu van de browser (meestal ⋮ rechtsboven).</li>
              <li>
                Kies <strong>Toevoegen aan startscherm</strong> of <strong>App installeren</strong>.
              </li>
            </>
          )}
        </ol>
      )}
    </div>
  );
}
