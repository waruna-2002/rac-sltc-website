import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  getClientIp,
  checkServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";
import {
  getAdminUser,
  createOtp,
  DEFAULT_ADMIN_EMAIL,
} from "@/lib/adminUserStore";
import { sendOtpEmail } from "@/lib/emailService";
import { logSecurityEvent, maskEmail } from "@/lib/socLogger";

export async function POST(request) {
  try {
    const ip = getClientIp(request);

    const rateCheck = checkServerRateLimit(`forgot:${ip}`, {
      limit: 3,
      windowMs: 15 * 60 * 1000,
    });

    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "AUTH_LOCKOUT",
        severity: "HIGH",
        request,
        outcome: "DENIED",
        details: { scope: "forgot_password", retryAfter: rateCheck.resetInSeconds },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many password reset requests from this network. Please wait."
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = (body.email || DEFAULT_ADMIN_EMAIL).toLowerCase().trim();

    const admin = await getAdminUser(email);
    if (!admin) {
      await logSecurityEvent({
        eventType: "AUTH_PASSWORD_RESET_REQUEST",
        severity: "MEDIUM",
        actor: { email: maskEmail(email), role: "unknown" },
        request,
        outcome: "DENIED",
        details: { reason: "unknown_email" },
      });
      // Uniform response to prevent admin email enumeration
      return NextResponse.json({
        success: true,
        email,
        tempToken: crypto.randomBytes(24).toString("hex"),
        message: `If ${email} is registered as an Administrator, a 6-digit reset code has been dispatched.`,
      });
    }

    const otpData = await createOtp(email, "password_reset");
    if (!otpData) {
      return NextResponse.json(
        { success: false, error: "Failed to generate password reset code." },
        { status: 500 }
      );
    }

    await sendOtpEmail({
      to: email,
      otp: otpData.code,
      purpose: "password_reset",
    });

    await logSecurityEvent({
      eventType: "AUTH_PASSWORD_RESET_REQUEST",
      severity: "HIGH",
      actor: { email, role: admin.role || "super_admin" },
      request,
      outcome: "SUCCESS",
    });

    return NextResponse.json({
      success: true,
      email,
      tempToken: otpData.tempToken,
      message: `If ${email} is registered as an Administrator, a 6-digit reset code has been dispatched.`,
    });
  } catch (error) {
    console.error("POST /api/auth/forgot-password error:", error);
    return NextResponse.json(
      { success: false, error: "Forgot password service error." },
      { status: 500 }
    );
  }
}
