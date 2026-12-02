import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { executeLaunch } from "@/lib/launchStore";
import { getSession } from "@/lib/serverAuth";
import {
  getClientIp,
  checkServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";
import { logSecurityEvent } from "@/lib/socLogger";

export const dynamic = "force-dynamic";

function safeKeyMatch(input, expected) {
  if (
    !input ||
    typeof input !== "string" ||
    !expected ||
    typeof expected !== "string"
  ) {
    return false;
  }
  const inputBuf = Buffer.from(input.trim());
  const expectedBuf = Buffer.from(expected.trim());
  if (inputBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(inputBuf, expectedBuf);
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rateCheck = checkServerRateLimit(`launch_trigger:${ip}`, {
      limit: 5,
      windowMs: 10 * 60 * 1000,
    });

    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "AUTH_LOCKOUT",
        severity: "HIGH",
        request,
        outcome: "DENIED",
        details: { scope: "launch_trigger", retryAfter: rateCheck.resetInSeconds },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many launch attempts from this network. Access temporarily throttled."
      );
    }

    const body = await request.json().catch(() => ({}));
    const { key, name } = body;

    const expectedKey = process.env.LAUNCH_SECRET_KEY;
    const session = await getSession(request);

    const isKeyValid = expectedKey ? safeKeyMatch(key, expectedKey) : false;
    const isAdmin =
      session.authenticated &&
      ["super_admin", "project_editor"].includes(session.role);

    if (!isKeyValid && !isAdmin) {
      await logSecurityEvent({
        eventType: "LAUNCH_KEY_FAILED",
        severity: "HIGH",
        request,
        outcome: "DENIED",
        details: { keyConfigured: Boolean(expectedKey) },
      });
      return NextResponse.json(
        {
          success: false,
          error: "Invalid launch authorization key. Access denied.",
        },
        { status: 401 }
      );
    }

    const launcherName =
      name?.trim() || (isAdmin ? `Admin (${session.role})` : "Chief Guest");
    const result = await executeLaunch({ launchedBy: launcherName });

    await logSecurityEvent({
      eventType: "LAUNCH_TRIGGERED",
      severity: "CRITICAL",
      actor: isAdmin
        ? { email: session.email, role: session.role }
        : { email: "vip_key", role: "chief_guest" },
      request,
      outcome: "SUCCESS",
      details: { launchedBy: launcherName },
    });

    return NextResponse.json({
      success: true,
      message: "Website has been officially launched!",
      launchedAt: result.launchedAt,
      launchedBy: launcherName,
    });
  } catch (error) {
    console.error("Error during launch trigger:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error triggering launch sequence.",
      },
      { status: 500 }
    );
  }
}
