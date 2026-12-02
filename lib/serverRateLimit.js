import { NextResponse } from "next/server";

// In-memory token bucket / sliding window storage
const ipTracker = new Map();

const IP_FORMAT_RE = /^[a-fA-F0-9:.]{3,45}$/;

function cleanIpCandidate(raw) {
  if (!raw || typeof raw !== "string") return null;
  const first = raw.split(",")[0].trim().replace(/^::ffff:/i, "");
  return IP_FORMAT_RE.test(first) ? first : null;
}

/**
 * Extract Client IP safely without trusting spoofable client headers
 * unless running behind Vercel or an explicitly trusted reverse proxy.
 */
export function getClientIp(request) {
  if (!request) return "127.0.0.1";

  // 1. Vercel edge-injected header (cannot be spoofed by external clients on Vercel)
  const vercelIp = cleanIpCandidate(request.headers?.get("x-vercel-forwarded-for"));
  if (vercelIp) return vercelIp;

  // 2. Trusted proxy headers only when deployed on Vercel or TRUST_PROXY=true
  if (process.env.VERCEL === "1" || process.env.TRUST_PROXY === "true") {
    const realIp = cleanIpCandidate(request.headers?.get("x-real-ip"));
    if (realIp) return realIp;

    const cfIp = cleanIpCandidate(request.headers?.get("cf-connecting-ip"));
    if (cfIp) return cfIp;

    const forwarded = cleanIpCandidate(request.headers?.get("x-forwarded-for"));
    if (forwarded) return forwarded;
  }

  // 3. Direct socket / NextRequest IP fallback
  if (typeof request.ip === "string") {
    const direct = cleanIpCandidate(request.ip);
    if (direct) return direct;
  }

  return "127.0.0.1";
}

/**
 * Check and register an attempt for a rate-limit key
 * @param {string} key - Unique key combining scope and IP/account
 * @param {object} options - { limit: number, windowMs: number }
 */
export function checkServerRateLimit(key, { limit = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const now = Date.now();

  // Lazy clean-up if memory Map exceeds 2000 entries
  if (ipTracker.size > 2000) {
    for (const [k, v] of ipTracker.entries()) {
      if (now > v.resetTime) {
        ipTracker.delete(k);
      }
    }
  }

  const record = ipTracker.get(key);

  if (!record || now > record.resetTime) {
    ipTracker.set(key, { count: 1, resetTime: now + windowMs });
    return {
      allowed: true,
      remaining: limit - 1,
      resetInSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (record.count >= limit) {
    const resetInSeconds = Math.ceil((record.resetTime - now) / 1000);
    return {
      allowed: false,
      remaining: 0,
      resetInSeconds,
    };
  }

  record.count += 1;
  return {
    allowed: true,
    remaining: limit - record.count,
    resetInSeconds: Math.ceil((record.resetTime - now) / 1000),
  };
}

/**
 * Reset rate limit counter on successful action
 */
export function resetServerRateLimit(key) {
  ipTracker.delete(key);
}

/**
 * Standard 429 Too Many Requests response builder
 */
export function rateLimitExceededResponse(
  resetInSeconds,
  message = "Too many requests from your IP address."
) {
  return NextResponse.json(
    {
      success: false,
      error: `${message} Please try again in ${resetInSeconds} seconds.`,
      retryAfter: resetInSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(resetInSeconds),
      },
    }
  );
}
