import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { NextResponse } from "next/server";
import { sanitizeInput } from "@/lib/security";

const TOKEN_SCOPE = "christmas_game";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Per-process fallback secret in development only if JWT_SECRET is not configured.
const devFallbackSecret =
  process.env.NODE_ENV !== "production"
    ? crypto.randomBytes(32).toString("hex")
    : null;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET || devFallbackSecret;
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is not configured.");
  }
  return secret;
}

const ALLOWED_ORIGINS = new Set([
  "https://rotaract.sltc.ac.lk",
  "https://www.rotaract.sltc.ac.lk",
]);

if (process.env.NEXT_PUBLIC_SITE_URL) {
  try {
    ALLOWED_ORIGINS.add(new URL(process.env.NEXT_PUBLIC_SITE_URL).origin);
  } catch {
    // Ignore malformed NEXT_PUBLIC_SITE_URL
  }
}

if (process.env.NODE_ENV !== "production") {
  ALLOWED_ORIGINS.add("http://localhost:3000");
  ALLOWED_ORIGINS.add("http://127.0.0.1:3000");
}

function resolveAllowedOrigin(request) {
  const origin = request?.headers?.get("origin");
  if (!origin) return null;
  if (ALLOWED_ORIGINS.has(origin)) return origin;

  const host = request?.headers?.get("host");
  if (host && (origin === `https://${host}` || origin === `http://${host}`)) {
    return origin;
  }

  return null;
}

/**
 * Shared CORS headers restricted to the official site and same-host/dev origins.
 */
export function getChristmasCorsHeaders(request = null) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  const allowedOrigin = resolveAllowedOrigin(request);
  if (allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
  }
  return headers;
}

/**
 * Preflight OPTIONS response with CORS headers.
 */
export function corsOptionsResponse(request = null) {
  return new NextResponse(null, {
    status: 204,
    headers: getChristmasCorsHeaders(request),
  });
}

/**
 * Return JSON response with CORS headers and optional extra headers.
 */
export function jsonWithCors(body, status = 200, extraHeaders = {}, request = null) {
  const baseCache = extraHeaders["Cache-Control"] || "no-store";
  const cacheControl = baseCache.includes("no-transform")
    ? baseCache
    : `${baseCache}, no-transform`;

  return NextResponse.json(body, {
    status,
    headers: {
      ...getChristmasCorsHeaders(request),
      ...extraHeaders,
      "Cache-Control": cacheControl,
    },
  });
}

/**
 * Verify the SHA-256 run integrity signature sent by the game client.
 */
export function verifyRunSignature({
  runId,
  nonce,
  score,
  regularChimneys,
  goldenChimneys,
  regularRoofs,
  goldenRoofs,
  giftsMissed,
  sig,
}) {
  if (typeof sig !== "string" || !/^[a-f0-9]{64}$/i.test(sig)) {
    return false;
  }
  const payload = `${runId}:${nonce}:${score}:${regularChimneys}:${goldenChimneys}:${regularRoofs}:${goldenRoofs}:${giftsMissed}`;
  const expected = crypto.createHash("sha256").update(payload).digest("hex");
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(sig.toLowerCase(), "hex")
  );
}

/**
 * Normalize an email by stripping all whitespace and converting to lowercase.
 */
export function normalizeEmail(rawEmail) {
  if (typeof rawEmail !== "string") return "";
  return rawEmail.replace(/\s+/g, "").toLowerCase();
}

/**
 * Validate normalized email address.
 */
export function isValidEmail(email) {
  return Boolean(email && email.length <= 254 && EMAIL_REGEX.test(email));
}

/**
 * Validate display name and sanitize HTML/script content.
 */
export function normalizeDisplayName(rawName) {
  if (typeof rawName !== "string") return "";
  return sanitizeInput(rawName).replace(/\s+/g, " ").trim();
}

/**
 * Validate password string length.
 */
export function validatePassword(password) {
  if (typeof password !== "string" || password.length === 0) {
    return { valid: false, error: "Password is required." };
  }
  if (password.length < 6) {
    return { valid: false, error: "Password must be at least 6 characters." };
  }
  if (password.length > 128) {
    return { valid: false, error: "Password is too long." };
  }
  return { valid: true };
}

/**
 * Issue a signed JWT for a Christmas game player.
 */
export function signPlayerToken(player) {
  return jwt.sign(
    {
      sub: String(player._id),
      email: player.email,
      scope: TOKEN_SCOPE,
    },
    getJwtSecret(),
    { expiresIn: "30d" }
  );
}

/**
 * Extract and verify Bearer JWT from Authorization header.
 */
export function verifyPlayerRequest(request) {
  const authHeader = request?.headers?.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { valid: false, error: "Missing or invalid Authorization header." };
  }

  try {
    const decoded = jwt.verify(match[1].trim(), getJwtSecret());
    if (!decoded || decoded.scope !== TOKEN_SCOPE || !decoded.sub) {
      return { valid: false, error: "Invalid player token." };
    }
    return { valid: true, playerId: String(decoded.sub), email: decoded.email };
  } catch (err) {
    const message =
      err?.name === "TokenExpiredError"
        ? "Session expired. Please log in again."
        : "Invalid authentication token.";
    return { valid: false, error: message };
  }
}

/**
 * Public-safe player projection (excludes passwordHash).
 */
export function serializePlayer(player) {
  return {
    id: String(player._id),
    name: player.name,
    email: player.email,
    bestScore: player.bestScore ?? 0,
    gamesPlayed: player.gamesPlayed ?? 0,
    createdAt: player.createdAt,
    updatedAt: player.updatedAt,
  };
}
