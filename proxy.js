import { NextResponse } from "next/server";

const PROBE_PATHS = [
  "/wp-admin",
  "/wp-login.php",
  "/phpmyadmin",
  "/.env",
  "/.git",
  "/administrator",
];

export function proxy(request) {
  const { pathname } = request.nextUrl;
  const lower = pathname.toLowerCase();

  // Immediately drop common vulnerability scanner probes
  if (PROBE_PATHS.some((p) => lower === p || lower.startsWith(`${p}/`))) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const response = NextResponse.next();

  // Prevent search engine indexing of secret portal routes
  if (lower.startsWith("/portal/")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("Cache-Control", "no-store, max-age=0");
  }

  return response;
}

export const config = {
  matcher: [
    "/portal/:path*",
    "/wp-admin/:path*",
    "/wp-login.php",
    "/phpmyadmin/:path*",
    "/.env",
    "/.git/:path*",
    "/administrator/:path*",
  ],
};
