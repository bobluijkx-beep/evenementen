import { NextResponse } from "next/server";
import { prisma, syncPosPayment } from "@lions/core";

export const dynamic = "force-dynamic";

/** Mollie meldt dat een kraampinbetaling is veranderd (body: id=tr_…). De inhoud wordt niet vertrouwd:
 * syncPosPayment haalt de status zelf op bij Mollie. Ook als de kassa-app intussen dicht is, wordt een
 * geslaagde betaling zo alsnog als verkoop vastgelegd. */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const id = String(form?.get("id") ?? "");
  if (!/^tr_[A-Za-z0-9]+$/.test(id)) return new NextResponse("ok");
  const pos = await prisma.stallPosPayment.findUnique({ where: { molliePaymentId: id }, select: { id: true } });
  if (!pos) return new NextResponse("ok");
  try {
    await syncPosPayment(pos.id);
  } catch {
    // Mollie probeert het later opnieuw.
    return new NextResponse("retry", { status: 500 });
  }
  return new NextResponse("ok");
}
