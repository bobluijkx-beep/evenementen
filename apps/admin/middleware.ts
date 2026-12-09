import { NextResponse, type NextRequest } from "next/server";
// Let op: bewust een subpath-import, niet de @lions/core-barrel. Middleware draait in
// de Edge-runtime, die geen node:crypto/Prisma-engine ondersteunt — die zitten wél in de
// rest van @lions/core (settings-encryptie, checkout, db). Alleen deze functie is
// edge-safe.
import { createServerSupabaseClient } from "@lions/core/auth/supabase-server";

// Ververst de Supabase-sessie op elk request en stuurt niet-ingelogde bezoekers naar
// /login. De echte RBAC-grens zit in requireRole() per pagina/Server Action — dit is
// alleen de coarse "ben je uberhaupt ingelogd"-check.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerSupabaseClient({
    getAll: () => request.cookies.getAll(),
    setAll: (cookiesToSet) => {
      cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
      response = NextResponse.next({ request });
      cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options as never));
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLoginPage = request.nextUrl.pathname.startsWith("/login");
  // Wachtwoord-vergeten-flow moet ook zonder (of met een net-uitgewisselde recovery-)
  // sessie bereikbaar zijn — dit zijn de enige andere publieke pagina's. /api-routes
  // authenticeren zichzelf (bv. QStash's signature-verificatie in
  // /api/qstash/send-bulk-batch) — die krijgen nooit een browsersessie mee, dus zonder
  // deze uitzondering stuurde deze middleware QStash's eigen server-naar-server-aanroep
  // stilletjes door naar /login (een 307) i.p.v. 'm te laten verwerken.
  const isPublicPage =
    isLoginPage ||
    request.nextUrl.pathname.startsWith("/wachtwoord-vergeten") ||
    request.nextUrl.pathname.startsWith("/wachtwoord-resetten") ||
    request.nextUrl.pathname.startsWith("/auth/reset-callback") ||
    request.nextUrl.pathname.startsWith("/api/");

  if (!user && !isPublicPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Tabbladicoon (app/icon.png, app/apple-icon.png) ook zonder login, bv. op de inlogpagina.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png).*)"],
};
