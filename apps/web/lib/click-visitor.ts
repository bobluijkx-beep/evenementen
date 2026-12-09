import type { NextRequest, NextResponse } from "next/server";
import { VISITOR_COOKIE, VISITOR_COOKIE_MAX_AGE_SECONDS, hashIp, isValidVisitorId, newVisitorId } from "@lions/core";

/** Apparaat (cookie-id, nieuw als die er nog niet is) en gehasht internetadres van de bezoeker, voor de
 * unieke klikken en het uitsluiten van eigen apparaten (zie packages/core/src/marketing/click-tracking.ts). */
export function getClickVisitor(request: NextRequest) {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value;
  const visitorId = isValidVisitorId(existing) ? existing : newVisitorId();
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "onbekend";
  return { visitorId, isNew: visitorId !== existing, ipHash: hashIp(ip) };
}

export function setVisitorCookie(response: NextResponse, visitorId: string) {
  response.cookies.set(VISITOR_COOKIE, visitorId, {
    maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
