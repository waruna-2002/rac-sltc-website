import { NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/serverAuth";
import {
  getClientIp,
  checkServerRateLimit,
  resetServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";
import {
  getAdminUser,
  verifyPassword,
  verifyDeviceToken,
  signDeviceToken,
  checkDeviceTrustStatus,
  registerTrustedDevice,
  createOtp,
  TRUSTED_DEVICE_COOKIE_NAME,
  DEFAULT_ADMIN_EMAIL,
} from "@/lib/adminUserStore";
import { sendOtpEmail } from "@/lib/emailService";
import { logSecurityEvent } from "@/lib/socLogger";

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const userAgent = request.headers.get("user-agent") || "Unknown Browser";

    const rateCheck = checkServerRateLimit(`login:${ip}`, {
      limit: 5,
      windowMs: 15 * 60 * 1000,
    });

    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "AUTH_LOCKOUT",
        severity: "HIGH",
        request,
        outcome: "DENIED",
        details: { scope: "login_ip", retryAfter: rateCheck.resetInSeconds },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many failed login attempts from this network."
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = (body.email || DEFAULT_ADMIN_EMAIL).toLowerCase().trim();
    const password = (body.password || body.passcode || "").trim();

    if (!password) {
      return NextResponse.json(
        { success: false, error: "Password is required." },
        { status: 400 }
      );
    }

    // Secondary account-level rate limit (prevents distributed/proxy brute-force)
    const acctRate = checkServerRateLimit(`login-acct:${email}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!acctRate.allowed) {
      await logSecurityEvent({
        eventType: "AUTH_LOCKOUT",
        severity: "CRITICAL",
        actor: { email, role: "unknown" },
        request,
        outcome: "DENIED",
        details: { scope: "login_account", retryAfter: acctRate.resetInSeconds },
      });
      return rateLimitExceededResponse(
        acctRate.resetInSeconds,
        "Account temporarily locked due to repeated failed attempts."
      );
    }

    const admin = await getAdminUser(email);

    if (!admin) {
      await logSecurityEvent({
        eventType: "AUTH_LOGIN_FAILED",
        severity: "MEDIUM",
        actor: { email, role: "unknown" },
        request,
        outcome: "FAILURE",
        details: { reason: "unknown_admin_email", remaining: rateCheck.remaining },
      });
      return NextResponse.json(
        {
          success: false,
          error: `Invalid email or password. (${rateCheck.remaining} attempts remaining)`,
          remainingAttempts: rateCheck.remaining,
        },
        { status: 401 }
      );
    }

    const isMatch = verifyPassword(password, admin.passwordHash, admin.passwordSalt);

    if (!isMatch) {
      await logSecurityEvent({
        eventType: "AUTH_LOGIN_FAILED",
        severity: rateCheck.remaining <= 1 ? "HIGH" : "MEDIUM",
        actor: { email, role: admin.role || "super_admin" },
        request,
        outcome: "FAILURE",
        details: { reason: "incorrect_password", remaining: rateCheck.remaining },
      });
      return NextResponse.json(
        {
          success: false,
          error: `Incorrect password! (${rateCheck.remaining} attempts remaining before temporary lockout)`,
          remainingAttempts: rateCheck.remaining,
        },
        { status: 401 }
      );
    }

    // Trusted device verification strictly via HttpOnly cookie
    const deviceCookie = request.cookies.get(TRUSTED_DEVICE_COOKIE_NAME)?.value;
    const clientDeviceId = verifyDeviceToken(deviceCookie);
    const trustCheck = checkDeviceTrustStatus(admin, clientDeviceId);

    if (trustCheck.trusted) {
      resetServerRateLimit(`login:${ip}`);
      resetServerRateLimit(`login-acct:${email}`);
      await registerTrustedDevice(email, {
        deviceId: clientDeviceId,
        userAgent,
        ip,
      });

      const token = createSessionToken(admin.role || "super_admin", {
        tokenVersion: admin.tokenVersion ?? 1,
        email,
      });
      const signedDevice = signDeviceToken(clientDeviceId);

      await logSecurityEvent({
        eventType: "AUTH_LOGIN_SUCCESS",
        severity: "INFO",
        actor: { email, role: admin.role || "super_admin" },
        request,
        outcome: "SUCCESS",
        details: { method: "trusted_device" },
      });

      const response = NextResponse.json({
        success: true,
        directLogin: true,
        role: admin.role || "super_admin",
        message: "Welcome back! Device authenticated.",
      });

      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 7 * 24 * 60 * 60,
      });

      response.cookies.set(TRUSTED_DEVICE_COOKIE_NAME, signedDevice, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 90 * 24 * 60 * 60,
      });

      return response;
    }

    // Untrusted device or expired 3-day inactivity: require 2FA OTP
    const otpData = await createOtp(email, "login_2fa");
    if (!otpData) {
      return NextResponse.json(
        { success: false, error: "Failed to generate security OTP." },
        { status: 500 }
      );
    }

    await sendOtpEmail({
      to: email,
      otp: otpData.code,
      purpose: "login_2fa",
    });

    await logSecurityEvent({
      eventType: "AUTH_OTP_SENT",
      severity: "MEDIUM",
      actor: { email, role: admin.role || "super_admin" },
      request,
      outcome: "SUCCESS",
      details: { reason: trustCheck.reason },
    });

    const isInactive = trustCheck.reason === "inactivity_3_days";
    const statusNote = isInactive
      ? "Your trusted device has been inactive for more than 3 days. A 6-digit OTP has been sent to your email to re-verify."
      : "Login detected from a new browser/device. A 6-digit verification code has been dispatched to your email.";

    return NextResponse.json({
      success: true,
      requireOtp: true,
      email,
      tempToken: otpData.tempToken,
      reason: trustCheck.reason,
      message: statusNote,
    });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { success: false, error: "Authentication service error." },
      { status: 500 }
    );
  }
}
