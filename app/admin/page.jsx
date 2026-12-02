import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { logSecurityEvent } from "@/lib/socLogger";

export const dynamic = "force-dynamic";

export default async function DecoyAdminPage() {
  const hdrs = await headers();
  const ip =
    hdrs.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    hdrs.get("x-real-ip") ||
    "unknown";
  const ua = hdrs.get("user-agent") || "";

  await logSecurityEvent({
    eventType: "ADMIN_PORTAL_PROBE",
    severity: "MEDIUM",
    ip,
    userAgent: ua,
    endpoint: "/admin",
    method: "GET",
    outcome: "DENIED",
    details: { reason: "legacy_admin_path_probed" },
  });

  notFound();
}
