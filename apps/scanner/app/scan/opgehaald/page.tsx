import { redirect } from "next/navigation";

/** Oude link: de lijst opgehaalde bestellingen staat nu in Bestellingen (filter Opgehaald). */
export default function PickedUpPage() {
  redirect("/scan/bestellingen?filter=opgehaald");
}
