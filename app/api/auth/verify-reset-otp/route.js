import { NextResponse } from "next/server";
import {
  getClientIp,
  checkServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";
import {
  verifyOtp,
  createPasswordResetToken,
  DEFAULT_ADMIN_EMAIL,
} from "@/lib/adminUserStore";
import { logSecurityEvent } from "@/lib/socLogger";

export async function POST(request) {
  try {
    const ip = getClientIp(request);

    const rateCheck = checkServerRateLimit(`verify-reset:${ip}`, {
      limit: 6,
      windowMs: 15 * 60 * 1000,
    });

    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "AUTH_LOCKOUT",
        severity: "HIGH",
        request,
        outcome: "DENIED",
        details: { scope: "verify_reset_otp", retryAfter: rateCheck.resetInSeconds },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many verification attempts."
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = (body.email || DEFAULT_ADMIN_EMAIL).toLowerCase().trim();
    const otp = (body.otp || "").toString().trim();
    const tempToken = (body.tempToken || "").trim();

    if (!otp || !tempToken) {
      return NextResponse.json(
        { success: false, error: "6-digit OTP code and verification token are required." },
        { status: 400 }
      );
    }

    const otpResult = await verifyOtp(email, otp, "password_reset", tempToken);

    if (!otpResult.valid) {
      await logSecurityEvent({
        eventType: "AUTH_OTP_FAILED",
        severity: "HIGH",
        actor: { email, role: "super_admin" },
        request,
        outcome: "FAILURE",
        details: { purpose: "password_reset", reason: otpResult.error },
      });
      return NextResponse.json(
        {
          success: false,
          error: otpResult.error || "Invalid verification code.",
          remainingAttempts: otpResult.remainingAttempts,
        },
        { status: 400 }
      );
    }

    const resetToken = await createPasswordResetToken(email);

    await logSecurityEvent({
      eventType: "AUTH_OTP_VERIFIED",
      severity: "HIGH",
      actor: { email, role: "super_admin" },
      request,
      outcome: "SUCCESS",
      details: { purpose: "password_reset" },
    });

    return NextResponse.json({
      success: true,
      resetToken,
      message: "OTP verified successfully. You may now set your new password.",
    });
  } catch (error) {
    console.error("POST /api/auth/verify-reset-otp error:", error);
    return NextResponse.json(
      { success: false, error: "OTP verification service error." },
      { status: 500 }
    );
  }
}
