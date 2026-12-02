import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { DEFAULT_ADMIN_EMAIL, getAdminTokenVersion } from "@/lib/adminUserStore";
import { logSecurityEvent } from "@/lib/socLogger";

export const SESSION_COOKIE_NAME = "rotaract_admin_session";

const dynamicFallbackSecret = crypto.randomBytes(32).toString("hex");

export function getSessionSecret() {
  return process.env.ADMIN_SESSION_SECRET || dynamicFallbackSecret;
}

export function getAdminPortalKey() {
  return process.env.ADMIN_PORTAL_KEY || "";
}

export function getAdminPortalPath() {
  const key = getAdminPortalKey();
  return key ? `/portal/${key}` : null;
}

export function verifyAdminPasscode(passcode) {
  if (!passcode || typeof passcode !== "string") {
    return { success: false, error: "Passcode is required" };
  }

  const cleanPasscode = passcode.trim();
  const adminPass =
    process.env.ADMIN_PASSCODE ||
    (process.env.NODE_ENV === "production" ? null : "admin123");
  const projectPass =
    process.env.PROJECT_PASSCODE ||
    (process.env.NODE_ENV === "production" ? null : "project123");

  if (!adminPass && !projectPass) {
    return {
      success: false,
      error: "Admin passcodes are not configured on server.",
    };
  }

  let isSuperAdmin = false;
  let isProjectEditor = false;
  const inputBuf = Buffer.from(cleanPasscode);

  if (adminPass) {
    const adminBuf = Buffer.from(adminPass);
    if (
      adminBuf.length === inputBuf.length &&
      crypto.timingSafeEqual(adminBuf, inputBuf)
    ) {
      isSuperAdmin = true;
    }
  }

  if (projectPass) {
    const projBuf = Buffer.from(projectPass);
    if (
      projBuf.length === inputBuf.length &&
      crypto.timingSafeEqual(projBuf, inputBuf)
    ) {
      isProjectEditor = true;
    }
  }

  if (isSuperAdmin) {
    return { success: true, role: "super_admin" };
  }
  if (isProjectEditor) {
    return { success: true, role: "project_editor" };
  }

  return { success: false, error: "Incorrect passcode" };
}

/**
 * Create a cryptographically signed HMAC-SHA256 session token with tokenVersion
 */
export function createSessionToken(role, optionsOrDays = 7) {
  const opts =
    typeof optionsOrDays === "number"
      ? { expiresInDays: optionsOrDays }
      : optionsOrDays || {};

  const expiresInDays = opts.expiresInDays ?? 7;
  const tokenVersion = opts.tokenVersion ?? 1;
  const email = opts.email || DEFAULT_ADMIN_EMAIL;

  const payload = {
    role,
    email,
    ver: tokenVersion,
    iat: Date.now(),
    exp: Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${signature}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") {
    return { valid: false, error: "Missing token" };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, error: "Malformed token" };
  }

  const [payloadB64, signature] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);

  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { valid: false, error: "Invalid cryptographic signature" };
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8")
    );

    if (Date.now() > payload.exp) {
      return { valid: false, error: "Session token expired" };
    }

    if (!["super_admin", "project_editor"].includes(payload.role)) {
      return { valid: false, error: "Invalid session role" };
    }

    return {
      valid: true,
      role: payload.role,
      email: payload.email || DEFAULT_ADMIN_EMAIL,
      ver: payload.ver ?? 1,
      exp: payload.exp,
    };
  } catch {
    return { valid: false, error: "Failed to parse session payload" };
  }
}

/**
 * Extract, cryptographically verify, and check DB tokenVersion for session
 */
export async function getSession(request) {
  let token = null;

  if (request && request.cookies && typeof request.cookies.get === "function") {
    token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!token && request && request.headers) {
    const authHeader = request.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    }
  }

  if (!token) {
    return { authenticated: false, role: null };
  }

  const verification = verifySessionToken(token);
  if (!verification.valid) {
    return { authenticated: false, role: null, error: verification.error };
  }

  // Enforce server-side session revocation via tokenVersion
  const currentVersion = await getAdminTokenVersion(verification.email);
  if ((verification.ver ?? 1) !== currentVersion) {
    return {
      authenticated: false,
      role: null,
      error: "Session has been revoked.",
    };
  }

  return {
    authenticated: true,
    role: verification.role,
    email: verification.email,
  };
}

/**
 * Guard helper for API routes: checks session + allowedRoles and logs denials to SOC
 */
export async function requireAdmin(
  request,
  allowedRoles = ["super_admin", "project_editor"]
) {
  const session = await getSession(request);

  if (!session.authenticated) {
    logSecurityEvent({
      eventType: "ADMIN_ACCESS_DENIED",
      severity: "MEDIUM",
      request,
      outcome: "DENIED",
      details: { reason: session.error || "missing_or_invalid_session" },
    }).catch(() => {});

    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Unauthorized: Admin session required.",
        },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(session.role)) {
    logSecurityEvent({
      eventType: "ADMIN_ACCESS_DENIED",
      severity: "HIGH",
      actor: { email: session.email, role: session.role },
      request,
      outcome: "DENIED",
      details: { requiredRoles: allowedRoles, currentRole: session.role },
    }).catch(() => {});

    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          error: `Forbidden: This action requires role [${allowedRoles.join(", ")}]. Current role: ${session.role}`,
        },
        { status: 403 }
      ),
    };
  }

  return { authorized: true, role: session.role, email: session.email };
}
