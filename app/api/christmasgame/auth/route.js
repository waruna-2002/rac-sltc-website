import bcrypt from "bcryptjs";
import dbConnect from "@/lib/mongodb";
import ChristmasPlayer from "@/models/ChristmasPlayer";
import {
  corsOptionsResponse,
  isValidEmail,
  jsonWithCors,
  normalizeEmail,
  serializePlayer,
  signPlayerToken,
} from "@/lib/christmasGameAuth";
import {
  checkServerRateLimit,
  getClientIp,
  resetServerRateLimit,
} from "@/lib/serverRateLimit";
import { logSecurityEvent, maskEmail } from "@/lib/socLogger";

export async function OPTIONS(request) {
  return corsOptionsResponse(request);
}

export async function POST(request) {
  const ip = getClientIp(request);
  const rateKey = `christmasgame-auth:${ip}`;
  const rateCheck = checkServerRateLimit(rateKey, {
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });

  if (!rateCheck.allowed) {
    await logSecurityEvent({
      eventType: "GAME_AUTH_LOCKOUT",
      severity: "HIGH",
      request,
      outcome: "DENIED",
      details: { scope: "ip", retryAfter: rateCheck.resetInSeconds },
    });
    return jsonWithCors(
      {
        success: false,
        error: `Too many login attempts. Please try again in ${rateCheck.resetInSeconds} seconds.`,
      },
      429,
      { "Retry-After": String(rateCheck.resetInSeconds) },
      request
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonWithCors(
      { success: false, error: "Invalid JSON payload." },
      400,
      {},
      request
    );
  }

  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";

  if (!isValidEmail(email)) {
    return jsonWithCors(
      { success: false, error: "Please enter a valid email address." },
      400,
      {},
      request
    );
  }

  if (!password) {
    return jsonWithCors(
      { success: false, error: "Password is required." },
      400,
      {},
      request
    );
  }

  const acctRateKey = `christmasgame-auth-acct:${email}`;
  const acctRate = checkServerRateLimit(acctRateKey, {
    limit: 8,
    windowMs: 15 * 60 * 1000,
  });
  if (!acctRate.allowed) {
    await logSecurityEvent({
      eventType: "GAME_AUTH_LOCKOUT",
      severity: "HIGH",
      actor: { email: maskEmail(email), role: "player" },
      request,
      outcome: "DENIED",
      details: { scope: "account", retryAfter: acctRate.resetInSeconds },
    });
    return jsonWithCors(
      {
        success: false,
        error: `Too many login attempts for this account. Please try again in ${acctRate.resetInSeconds} seconds.`,
      },
      429,
      { "Retry-After": String(acctRate.resetInSeconds) },
      request
    );
  }

  try {
    await dbConnect();
    const player = await ChristmasPlayer.findOne({ email });

    if (!player) {
      return jsonWithCors(
        {
          success: true,
          status: "needs_name",
          action: "needs_name",
          needs_name: true,
          needsName: true,
          message: "Account not found. Please enter your name to sign up.",
        },
        200,
        {},
        request
      );
    }

    const passwordMatches = await bcrypt.compare(password, player.passwordHash);
    if (!passwordMatches) {
      await logSecurityEvent({
        eventType: "GAME_AUTH_FAILED",
        severity: "MEDIUM",
        actor: { email: maskEmail(email), role: "player" },
        request,
        outcome: "FAILURE",
      });
      return jsonWithCors(
        { success: false, error: "Incorrect password. Please try again." },
        401,
        {},
        request
      );
    }

    resetServerRateLimit(rateKey);
    resetServerRateLimit(acctRateKey);
    const token = signPlayerToken(player);

    return jsonWithCors(
      {
        success: true,
        status: "authenticated",
        token,
        player: serializePlayer(player),
      },
      200,
      {},
      request
    );
  } catch (error) {
    console.error("POST /api/christmasgame/auth error:", error);
    return jsonWithCors(
      {
        success: false,
        error: "Authentication service error. Please try again.",
      },
      500,
      {},
      request
    );
  }
}
