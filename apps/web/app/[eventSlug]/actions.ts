"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import {
  createOrder,
  lookupDutchAddress,
  normalizeHouseNumber,
  normalizeHouseNumberAddition,
  normalizePhone,
  normalizePostcode,
  formatDutchName,
  isValidEmail,
  normalizeEmail,
  type DeliveryAddress,
  EventCancelledError,
  DeliveryAreaError,
  OnlineOrdersClosedError,
  MinimumOrderError,
  InsufficientStockError,
  PickupSlotUnavailableError,
  prisma,
  getEventPublicUrl,
  getWebBaseUrl,
} from "@lions/core";

/** Straat en plaats bij postcode + huisnummer, voor het adresblok op de afrekenpagina. */
export async function lookupAddress(
  postcode: string,
  houseNumber: string,
): Promise<
  { status: "found"; street: string; city: string; additions: string[] } | { status: "notfound" } | { status: "error" }
> {
  try {
    const result = await lookupDutchAddress(String(postcode), String(houseNumber));
    return result
      ? { status: "found", street: result.street, city: result.city, additions: result.additions }
      : { status: "notfound" };
  } catch (err) {
    console.error("Adres opzoeken mislukt", err);
    return { status: "error" };
  }
}

export async function startCheckout(formData: FormData): Promise<void> {
  const eventId = String(formData.get("eventId") ?? "");
  const eventSlug = String(formData.get("eventSlug") ?? "");
  // Netjes opgemaakt, ook als de browser het niet deed: "Jan van der Berg", kleine letters in het e-mailadres.
  const buyerName = formatDutchName(String(formData.get("buyerName") ?? "")).slice(0, 100);
  const buyerEmail = normalizeEmail(String(formData.get("buyerEmail") ?? ""));
  // Checkbox is standaard aangevinkt (opt-out i.p.v. opt-in): een aangevinkte box stuurt
  // "on" mee, een uitgevinkte helemaal niets.
  const marketingOptIn = formData.get("marketingOptIn") === "on";
  const phoneRaw = String(formData.get("buyerPhone") ?? "").trim();
  const buyerPhone = phoneRaw ? normalizePhone(phoneRaw) : null;
  const wantsDelivery = formData.get("deliveryMethod") === "delivery";
  const powderedSugarBags = Math.max(0, Math.floor(Number(formData.get("powderedSugarBags") ?? 0)) || 0);
  const pickupSlotStart = wantsDelivery ? null : String(formData.get("pickupSlot") ?? "") || null;

  // Een combi-regel in de winkelwagen heeft als productId de synthetische sleutel
  // `bundle-<id>` (cart-context.tsx/producten/combi/[bundleId]/page.tsx) — hier weer
  // uitgesplitst naar het aparte bundleItems-argument van createOrder(), dat de combi
  // zelf (nogmaals, server-side) valideert en in losse productregels "uitpakt".
  const allQtyEntries = [...formData.entries()]
    .filter(([key]) => key.startsWith("qty_"))
    .map(([key, value]) => ({ id: key.slice("qty_".length), quantity: Number(value) }))
    .filter((entry) => entry.quantity > 0);

  const items = allQtyEntries
    .filter((entry) => !entry.id.startsWith("bundle-"))
    .map((entry) => {
      // amount_<id>: alleen aanwezig voor een donatieregel (checkout-form.tsx) — het door
      // de bezoeker gekozen bedrag. createOrder() valideert dit hoe dan ook opnieuw tegen
      // de minimumgrens voordat het ooit als prijs gebruikt wordt.
      const amountRaw = formData.get(`amount_${entry.id}`);
      const customAmountCents = amountRaw !== null ? Number(amountRaw) : undefined;
      return { productId: entry.id, quantity: entry.quantity, customAmountCents };
    });

  const bundleItems = allQtyEntries
    .filter((entry) => entry.id.startsWith("bundle-"))
    .map((entry) => ({ bundleId: entry.id.slice("bundle-".length), quantity: entry.quantity }));

  // Links terug naar de afrekenpagina: met of zonder /<slug>, afhankelijk van het domein.
  const eventForPath = await prisma.event.findUnique({
    where: { id: eventId || "-" },
    select: { slug: true, domain: true },
  });
  const basePath = eventForPath ? await getEventBasePath(eventForPath) : `/${eventSlug}`;
  const checkoutPage = (error: string) => eventHref(basePath, `/afrekenen?error=${error}`);

  if (!eventId || !buyerName || !buyerEmail || (items.length === 0 && bundleItems.length === 0)) {
    redirect(checkoutPage("stock"));
  }
  // Telefoonnummer is verplicht (ook bij afhalen), zodat we de koper kunnen bereiken — behalve bij alleen een
  // donatie (niets af te halen of te bezorgen). Of het écht alleen donaties zijn, bepaalt de database.
  const donationOnly =
    bundleItems.length === 0 &&
    items.length > 0 &&
    (await prisma.product.count({
      where: { id: { in: items.map((i) => i.productId) }, eventId, kind: "DONATION" },
    })) === new Set(items.map((i) => i.productId)).size;
  if (buyerEmail && !isValidEmail(buyerEmail)) redirect(checkoutPage("email"));
  if (!buyerPhone && phoneRaw) redirect(checkoutPage("phone"));
  if (!buyerPhone && !donationOnly) redirect(checkoutPage("phone"));

  // Bezorgen: een volledig adres is dan verplicht (de bezorger moet je kunnen vinden). createOrder() controleert nog of bezorgen voor dit evenement aan staat.
  let delivery: DeliveryAddress | null = null;
  if (wantsDelivery) {
    const postcode = normalizePostcode(String(formData.get("postcode") ?? ""));
    const houseNumber = normalizeHouseNumber(String(formData.get("houseNumber") ?? ""));
    const street = formatDutchName(String(formData.get("street") ?? "")).slice(0, 100);
    const city = formatDutchName(String(formData.get("city") ?? "")).slice(0, 80);
    if (!postcode || !houseNumber || !street || !city) redirect(checkoutPage("address"));
    delivery = {
      postcode,
      houseNumber,
      houseNumberAddition: normalizeHouseNumberAddition(String(formData.get("houseNumberAddition") ?? "")) || null,
      street,
      city,
    };
  }

  // Los van of de bestelling zelf lukt: de voorkeur die de koper nu aangeeft is meteen
  // leidend voor toekomstige mailings (EmailOptOut, dezelfde tabel als de afmeldlink in
  // e-mails gebruikt) — aan- en uitvinken werkt dus beide kanten op, niet alleen afmelden.
  if (marketingOptIn) {
    await prisma.emailOptOut.deleteMany({ where: { email: buyerEmail } });
  } else {
    await prisma.emailOptOut.upsert({ where: { email: buyerEmail }, create: { email: buyerEmail }, update: {} });
  }

  // Terug na betalen naar het domein van het evenement; de webhook (server-tot-server) blijft op het
  // hoofddomein, dat altijd werkt.
  // Publieke basis-URL van het evenement: https://www.oliebollenlions.nl (eigen domein) of
  // https://lionsfeest.nl/<slug>; Mollie stuurt de koper terug naar <basis>/bedankt.
  const redirectBaseUrl = eventForPath ? getEventPublicUrl(eventForPath) : `${getWebBaseUrl()}/${eventSlug}`;
  const webhookBaseUrl = getWebBaseUrl();
  // Herkomst voor admin → Campagnelinks: campagnelink of mailing (laatste klik) en anders de website
  // waar de koper vandaan kwam (zie referrer-capture.tsx).
  const cookieStore = await cookies();
  const mailingCampaignId = cookieStore.get("feest_ref")?.value;
  const campaignLinkId = cookieStore.get("lions_link")?.value;
  const referrerHost = cookieStore.get("lions_src")?.value;
  let checkoutUrl: string | null = null;

  try {
    const result = await createOrder({
      eventId,
      buyerName,
      buyerEmail,
      buyerPhone,
      delivery,
      items,
      bundleItems,
      redirectBaseUrl,
      webhookBaseUrl,
      mailingCampaignId,
      campaignLinkId,
      referrerHost,
      powderedSugarBags,
      pickupSlotStart,
    });
    checkoutUrl = result.checkoutUrl;
  } catch (err) {
    if (err instanceof InsufficientStockError) redirect(checkoutPage("stock"));
    if (err instanceof EventCancelledError) redirect(checkoutPage("cancelled"));
    if (err instanceof DeliveryAreaError) redirect(checkoutPage("area"));
    if (err instanceof OnlineOrdersClosedError) redirect(checkoutPage("closed"));
    if (err instanceof MinimumOrderError) redirect(checkoutPage("minimum"));
    if (err instanceof PickupSlotUnavailableError) redirect(checkoutPage("slot"));
    console.error("Checkout mislukt", err);
    redirect(checkoutPage("unknown"));
  }

  redirect(checkoutUrl ?? checkoutPage("unknown"));
}
