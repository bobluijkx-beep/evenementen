/** Sluiten van online bestellen op een ingesteld moment (Event.onlineOrdersCloseAt). Client-safe: ook de
 * aftelklok in de browser gebruikt dit. De kraamverkoop (scanner-app) valt hier bewust buiten. */

export const DEFAULT_ONLINE_ORDERS_CLOSED_MESSAGE = "Online bestellen is niet meer mogelijk.";

export function isOnlineOrderingClosed(
  event: { onlineOrdersCloseAt: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (!event.onlineOrdersCloseAt) return false;
  return now.getTime() >= new Date(event.onlineOrdersCloseAt).getTime();
}

export function onlineOrdersClosedMessage(event: { onlineOrdersClosedMessage: string | null }): string {
  return event.onlineOrdersClosedMessage?.trim() || DEFAULT_ONLINE_ORDERS_CLOSED_MESSAGE;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Resterende tijd in woorden voor de aftelklok: "3 dagen en 5 uur", "5 uur en 12 minuten" of
 * "12 minuten" (minimaal "1 minuut"). */
export function formatTimeLeft(ms: number): string {
  const totalMinutes = Math.max(1, Math.floor(ms / 60_000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${plural(days, "dag", "dagen")} en ${hours} uur` : plural(days, "dag", "dagen");
  if (hours > 0) return minutes > 0 ? `${hours} uur en ${plural(minutes, "minuut", "minuten")}` : `${hours} uur`;
  return plural(minutes, "minuut", "minuten");
}
