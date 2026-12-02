import bcrypt from "bcryptjs";
import dbConnect from "@/lib/mongodb";
import ChristmasPlayer from "@/models/ChristmasPlayer";
import {
  corsOptionsResponse,
  isValidEmail,
  jsonWithCors,
  normalizeDisplayName,
  normalizeEmail,
  serializePlayer,
  signPlayerToken,
  validatePassword,
} from "@/lib/christmasGameAuth";
import { checkServerRateLimit, getClientIp } from "@/lib/serverRateLimit";
import { logSecurityEvent } from "@/lib/socLogger";

export async function OPTIONS(request) {
  return corsOptionsResponse(request);
}

export async function POST(request) {
  const ip = getClientIp(request);
  const rateCheck = checkServerRateLimit(`christmasgame-register:${ip}`, {
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });

  if (!rateCheck.allowed) {
    await logSecurityEvent({
      eventType: "GAME_REGISTER_LOCKOUT",
      severity: "MEDIUM",
      request,
      outcome: "DENIED",
      details: { retryAfter: rateCheck.resetInSeconds },
    });
    return jsonWithCors(
      {
        success: false,
        error: `Too many sign-up attempts. Please try again in ${rateCheck.resetInSeconds} seconds.`,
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
    return jsonWithCors({ success: false, error: "Invalid JSON payload." }, 400, {}, request);
  }

  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";
  const name = normalizeDisplayName(body?.name);

  if (!isValidEmail(email)) {
    return jsonWithCors(
      { success: false, error: "Please enter a valid email address." },
      400,
      {},
      request
    );
  }

  const passwordCheck = validatePassword(password);
  if (!passwordCheck.valid) {
    return jsonWithCors({ success: false, error: passwordCheck.error }, 400, {}, request);
  }

  if (!name || name.length < 1 || name.length > 60) {
    return jsonWithCors(
      {
        success: false,
        error: "Display name is required (1 to 60 characters).",
      },
      400,
      {},
      request
    );
  }

  try {
    await dbConnect();

    const existing = await ChristmasPlayer.findOne({ email }).select("_id").lean();
    if (existing) {
      return jsonWithCors(
        {
          success: false,
          error: "An account with this email already exists. Please log in.",
        },
        409,
        {},
        request
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const player = await ChristmasPlayer.create({
      email,
      passwordHash,
      name,
      bestScore: 0,
      gamesPlayed: 0,
    });

    const token = signPlayerToken(player);

    return jsonWithCors(
      {
        success: true,
        status: "registered",
        token,
        player: serializePlayer(player),
      },
      201,
      {},
      request
    );
  } catch (error) {
    if (error?.code === 11000) {
      return jsonWithCors(
        {
          success: false,
          error: "An account with this email already exists. Please log in.",
        },
        409,
        {},
        request
      );
    }
    console.error("POST /api/christmasgame/register error:", error);
    return jsonWithCors(
      { success: false, error: "Registration failed. Please try again." },
      500,
      {},
      request
    );
  }
}
