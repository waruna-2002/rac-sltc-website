import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, getSession } from "@/lib/serverAuth";
import { logSecurityEvent } from "@/lib/socLogger";

export async function POST(request) {
  const session = await getSession(request).catch(() => ({ authenticated: false }));

  if (session.authenticated) {
    await logSecurityEvent({
      eventType: "AUTH_LOGOUT",
      severity: "INFO",
      actor: { email: session.email, role: session.role },
      request,
      outcome: "SUCCESS",
    });
  }

  const response = NextResponse.json({
    success: true,
    message: "Logged out successfully",
  });

  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}
