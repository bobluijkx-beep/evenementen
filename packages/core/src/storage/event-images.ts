import "server-only";
import { createAdminSupabaseClient } from "../auth/supabase-admin";

const BUCKET = "event-images";

// Bestandsnamen krijgen een tijdstempel: een nieuwe upload krijgt zo een nieuwe URL en de oude
// afbeelding blijft niet in de cache van browser/CDN hangen.
async function uploadToEventImages(path: string, file: File, errorLabel: string): Promise<string> {
  const supabase = createAdminSupabaseClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, {
    contentType: file.type || "application/octet-stream",
    upsert: true,
  });
  if (error) throw new Error(`${errorLabel} mislukt: ${error.message}`);

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Uploadt een hero-illustratie/foto voor een event naar de publiek-leesbare Supabase
 * Storage-bucket "event-images" (zelfde patroon als
 * packages/core/src/storage/product-images.ts, los bucket omdat het een ander soort
 * beeld is — sfeerbeeld voor de hele hero, geen productfoto). */
export async function uploadEventHeroImage(eventId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  return uploadToEventImages(`${eventId}-${Date.now()}.${ext}`, file, "Uploaden van hero-afbeelding");
}

/** Zelfde bucket, apart bestandspad — het clublogo dat onderaan de hero getoond wordt. */
export async function uploadEventLogoImage(eventId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  return uploadToEventImages(`${eventId}-logo-${Date.now()}.${ext}`, file, "Uploaden van logo");
}

/** Logo van een partner van het evenement (admin → Website → Partner). */
export async function uploadEventPartnerImage(eventId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  return uploadToEventImages(`${eventId}/partner-${Date.now()}.${ext}`, file, "Uploaden van partnerlogo");
}

/** Deelafbeelding (admin → Website → Vindbaarheid in Google): voorbeeldkaart bij gedeelde links. */
export async function uploadEventShareImage(eventId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  return uploadToEventImages(`${eventId}/deel-${Date.now()}.${ext}`, file, "Uploaden van deelafbeelding");
}

/** Foto voor een sectie van de paginabouwer (apps/admin paginabouwer). Eigen map per evenement. */
export async function uploadEventPageImage(eventId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  return uploadToEventImages(`${eventId}/pagina-${Date.now()}.${ext}`, file, "Uploaden van foto");
}
