"use client";

import { createContext, useContext } from "react";

export const EventBasePathContext = createContext<string | null>(null);

/** Geeft het link-voorvoegsel van het evenement door aan client-componenten (zie
 * lib/event-path.ts getEventBasePath): "" op het eigen domein, "/<slug>" op het hoofddomein. */
export function EventPathProvider({ basePath, children }: { basePath: string; children: React.ReactNode }) {
  return <EventBasePathContext.Provider value={basePath}>{children}</EventBasePathContext.Provider>;
}

/** `href("/producten")` → "/producten" op het eigen domein, "/oliebol/producten" elders. Zonder
 * provider valt het terug op "/<eventSlug>". */
export function useEventHref(eventSlug: string): (path?: string) => string {
  const basePath = useContext(EventBasePathContext) ?? `/${eventSlug}`;
  return (path = "") => {
    const joined = `${basePath}${path}`;
    if (!joined) return "/";
    return joined.startsWith("?") || joined.startsWith("#") ? `/${joined}` : joined;
  };
}
