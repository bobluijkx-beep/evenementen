import { NextResponse, type NextRequest } from "next/server";
import { findStaffByToken, STAFF_COOKIE } from "@lions/core";

export const dynamic = "force-dynamic";

/** Persoonlijke QR-code van een verkoper: zet de code in een cookie (een jaar geldig, alleen voor
 * deze app) en opent het startscherm op zijn naam. Een ongeldige of ingetrokken code -> /login. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const staff = await findStaffByToken(token);
  if (!staff) {
    return NextResponse.redirect(
      new URL("/login?error=" + encodeURIComponent("Deze QR-code is niet (meer) geldig."), request.url),
    );
  }
  const response = NextResponse.redirect(new URL("/", request.url));
  // De code van het werkjaar bewaren (een oude QR-code schuift door naar de verkoper van dit jaar).
  response.cookies.set(STAFF_COOKIE, staff.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
