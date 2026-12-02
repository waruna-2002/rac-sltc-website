import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import SecurityAuditLog from "@/models/SecurityAuditLog";
import AdminUser from "@/models/AdminUser";
import { requireAdmin } from "@/lib/serverAuth";
import {
  DEFAULT_ADMIN_EMAIL,
  incrementTokenVersion,
  revokeTrustedDevice,
} from "@/lib/adminUserStore";
import { getMemorySocLogs, logSecurityEvent } from "@/lib/socLogger";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const auth = await requireAdmin(request, ["super_admin"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const severity = searchParams.get("severity");
  const limit = Math.min(Math.max(Number(searchParams.get("limit")) || 100, 10), 250);

  try {
    await dbConnect();

    const query = {};
    if (severity && ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(severity)) {
      query.severity = severity;
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [logs, high24h, failedLogins24h, lockouts24h, adminDoc] = await Promise.all([
      SecurityAuditLog.find(query).sort({ timestamp: -1 }).limit(limit).lean(),
      SecurityAuditLog.countDocuments({
        timestamp: { $gte: since24h },
        severity: { $in: ["HIGH", "CRITICAL"] },
      }),
      SecurityAuditLog.countDocuments({
        timestamp: { $gte: since24h },
        eventType: "AUTH_LOGIN_FAILED",
      }),
      SecurityAuditLog.countDocuments({
        timestamp: { $gte: since24h },
        eventType: "AUTH_LOCKOUT",
      }),
      AdminUser.findOne({ email: auth.email || DEFAULT_ADMIN_EMAIL })
        .select("email trustedDevices passwordChangedAt tokenVersion")
        .lean(),
    ]);

    return NextResponse.json({
      success: true,
      source: "database",
      logs,
      stats: {
        high24h,
        failedLogins24h,
        lockouts24h,
        totalReturned: logs.length,
      },
      securityState: {
        email: adminDoc?.email || DEFAULT_ADMIN_EMAIL,
        tokenVersion: adminDoc?.tokenVersion ?? 1,
        passwordChangedAt: adminDoc?.passwordChangedAt || null,
        trustedDevices: (adminDoc?.trustedDevices || []).map((d) => ({
          deviceId: d.deviceId,
          ip: d.ip,
          userAgent: d.userAgent,
          createdAt: d.createdAt,
          lastActiveAt: d.lastActiveAt,
        })),
      },
    });
  } catch (error) {
    const memLogs = getMemorySocLogs(limit).filter(
      (l) => !severity || severity === "ALL" || l.severity === severity
    );
    return NextResponse.json({
      success: true,
      source: "memory_fallback",
      logs: memLogs,
      stats: {
        high24h: memLogs.filter((l) => ["HIGH", "CRITICAL"].includes(l.severity)).length,
        failedLogins24h: memLogs.filter((l) => l.eventType === "AUTH_LOGIN_FAILED").length,
        lockouts24h: memLogs.filter((l) => l.eventType === "AUTH_LOCKOUT").length,
        totalReturned: memLogs.length,
      },
      securityState: {
        email: auth.email || DEFAULT_ADMIN_EMAIL,
        trustedDevices: [],
      },
    });
  }
}

export async function POST(request) {
  const auth = await requireAdmin(request, ["super_admin"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => ({}));
  const { action, deviceId, details } = body;
  const actorEmail = auth.email || DEFAULT_ADMIN_EMAIL;

  if (action === "log_pii_export") {
    await logSecurityEvent({
      eventType: "ADMIN_PII_EXPORT",
      severity: "MEDIUM",
      actor: { email: actorEmail, role: auth.role },
      request,
      outcome: "SUCCESS",
      details: details || {},
    });
    return NextResponse.json({ success: true });
  }

  if (action === "revoke_device" && deviceId) {
    await revokeTrustedDevice(actorEmail, String(deviceId));
    await logSecurityEvent({
      eventType: "AUTH_DEVICE_REVOKED",
      severity: "HIGH",
      actor: { email: actorEmail, role: auth.role },
      request,
      outcome: "SUCCESS",
      details: { deviceId: String(deviceId) },
    });
    return NextResponse.json({
      success: true,
      message: "Trusted device revoked. 2FA OTP will be required on its next login.",
    });
  }

  if (action === "revoke_all_sessions") {
    const newVersion = await incrementTokenVersion(actorEmail);
    await logSecurityEvent({
      eventType: "AUTH_SESSION_REVOKED",
      severity: "CRITICAL",
      actor: { email: actorEmail, role: auth.role },
      request,
      outcome: "SUCCESS",
      details: { newTokenVersion: newVersion },
    });
    return NextResponse.json({
      success: true,
      message: "All active admin sessions and trusted devices have been revoked.",
    });
  }

  return NextResponse.json(
    { success: false, error: "Invalid SOC action." },
    { status: 400 }
  );
}
