import { NextResponse } from "next/server";
import { generateStallInvoicePdf, loadStallInvoice, stallInvoiceFilename, verifyInvoiceToken } from "@lions/core";

export const dynamic = "force-dynamic";

/** Factuur van een kraamverkoop als pdf, via de ondertekende link achter de QR-code in de kraam-app (of in de
 * mail). Zonder inloggen: alleen wie de link heeft, kan de factuur openen. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const verified = verifyInvoiceToken(decodeURIComponent(token));
  if (!verified) return new NextResponse("Deze factuurlink is ongeldig.", { status: 404 });
  const invoice = await loadStallInvoice(verified.invoiceId);
  if (!invoice) return new NextResponse("Factuur niet gevonden.", { status: 404 });
  const bytes = await generateStallInvoicePdf(invoice);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${stallInvoiceFilename(invoice)}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
