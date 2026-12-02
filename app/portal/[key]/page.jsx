import crypto from "node:crypto";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import AdminDashboardClient from "@/components/admin/AdminDashboardClient";
import { logSecurityEvent } from "@/lib/socLogger";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Management Console",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

function isValidPortalKey(inputKey) {
  const expected = process.env.ADMIN_PORTAL_KEY;
  if (!expected || !inputKey || typeof inputKey !== "string") {
    return false;
  }
  const inputBuf = Buffer.from(inputKey);
  const expectedBuf = Buffer.from(expected);
  if (inputBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(inputBuf, expectedBuf);
}

export default async function SecretPortalPage({ params }) {
  const { key } = await params;

  if (!isValidPortalKey(key)) {
    const hdrs = await headers();
    const ip =
      hdrs.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      hdrs.get("x-real-ip") ||
      "unknown";
    const ua = hdrs.get("user-agent") || "";

    await logSecurityEvent({
      eventType: "ADMIN_PORTAL_PROBE",
      severity: "HIGH",
      ip,
      userAgent: ua,
      endpoint: `/portal/[redacted]`,
      method: "GET",
      outcome: "DENIED",
      details: { reason: "invalid_portal_key" },
    });

    notFound();
  }

  return <AdminDashboardClient />;
}
