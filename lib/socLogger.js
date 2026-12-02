import nodemailer from "nodemailer";
import dbConnect from "@/lib/mongodb";
import SecurityAuditLog from "@/models/SecurityAuditLog";
import { getClientIp } from "@/lib/serverRateLimit";

const MAX_MEMORY_LOGS = 200;
const ALERT_COOLDOWN_MS = 5 * 60 * 1000; // 5 min per event+ip to prevent alert flooding

if (!global.__rac_soc_ring) {
  global.__rac_soc_ring = [];
}

if (!global.__rac_soc_alert_cooldown) {
  global.__rac_soc_alert_cooldown = new Map();
}

const SENSITIVE_KEY_RE = /password|passcode|secret|token|otp|hash|salt|cookie|authorization/i;

function sanitizeDetails(obj) {
  if (!obj || typeof obj !== "object") return {};
  if (Array.isArray(obj)) return obj.slice(0, 20);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      clean[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      clean[k] = v.slice(0, 300);
    } else if (typeof v === "object" && v !== null) {
      clean[k] = sanitizeDetails(v);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export function maskEmail(email) {
  if (!email || typeof email !== "string" || !email.includes("@")) return "unknown";
  return email.replace(/(.{2})(.*)(@.*)/, "$1***$3");
}

function getAlertTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;

  if (!user || !pass) return null;

  const cleanUser = user.trim();
  const cleanPass = pass.replace(/\s+/g, "");

  if (cleanUser.includes("@gmail.com") || host === "smtp.gmail.com") {
    return nodemailer.createTransport({
      service: "gmail",
      auth: { user: cleanUser, pass: cleanPass },
    });
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user: cleanUser, pass: cleanPass },
    tls: { rejectUnauthorized: process.env.NODE_ENV === "production" },
  });
}

async function dispatchSocAlert(entry) {
  const cooldownKey = `${entry.eventType}:${entry.ip}`;
  const now = Date.now();
  const lastAlert = global.__rac_soc_alert_cooldown.get(cooldownKey) || 0;
  if (now - lastAlert < ALERT_COOLDOWN_MS) {
    return;
  }
  global.__rac_soc_alert_cooldown.set(cooldownKey, now);

  // Lazy cleanup cooldown map
  if (global.__rac_soc_alert_cooldown.size > 500) {
    for (const [k, t] of global.__rac_soc_alert_cooldown.entries()) {
      if (now - t > ALERT_COOLDOWN_MS) {
        global.__rac_soc_alert_cooldown.delete(k);
      }
    }
  }

  const targetEmail =
    process.env.SOC_ALERT_EMAIL ||
    process.env.ADMIN_EMAIL ||
    "rotaractsltc@gmail.com";

  // 1. Optional Discord / Slack Webhook alert
  const webhookUrl = process.env.SOC_ALERT_WEBHOOK_URL;
  if (webhookUrl && webhookUrl.startsWith("https://")) {
    fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `🚨 **[SOC ${entry.severity}] ${entry.eventType}**\n• **Outcome:** ${entry.outcome}\n• **Endpoint:** \`${entry.method} ${entry.endpoint}\`\n• **IP:** \`${entry.ip}\`\n• **Actor:** ${entry.actor?.email || "anonymous"} (${entry.actor?.role || "guest"})\n• **Time:** ${entry.timestamp.toISOString()}`,
      }),
    }).catch((err) => console.warn("[SOC] Webhook alert failed:", err.message));
  }

  // 2. Email alert via SMTP
  const transporter = getAlertTransporter();
  if (!transporter || !targetEmail) return;

  const badgeColor =
    entry.severity === "CRITICAL"
      ? "#ef4444"
      : entry.severity === "HIGH"
      ? "#f97316"
      : "#eab308";

  const detailsStr = JSON.stringify(entry.details || {}, null, 2);

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || `"Rotaract SLTC SOC" <${process.env.SMTP_USER}>`,
      to: targetEmail,
      subject: `[SOC ${entry.severity}] ${entry.eventType} — Rotaract SLTC`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #0b0f17; color: #e2e8f0; border-radius: 16px; border: 1px solid #1e293b;">
          <div style="margin-bottom: 16px;">
            <span style="background: ${badgeColor}; color: #fff; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: bold;">
              SOC ${entry.severity} ALERT
            </span>
          </div>
          <h2 style="margin: 0 0 12px; color: #ffffff; font-size: 20px;">${entry.eventType}</h2>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #cbd5e1;">
            <tr><td style="padding: 6px 0; color: #94a3b8;">Timestamp:</td><td>${entry.timestamp.toISOString()}</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Outcome:</td><td><strong>${entry.outcome}</strong></td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Source IP:</td><td><code>${entry.ip}</code></td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Endpoint:</td><td><code>${entry.method} ${entry.endpoint}</code></td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">Actor:</td><td>${entry.actor?.email || "anonymous"} (${entry.actor?.role || "guest"})</td></tr>
            <tr><td style="padding: 6px 0; color: #94a3b8;">User-Agent:</td><td style="word-break: break-all;">${entry.userAgent || "N/A"}</td></tr>
          </table>
          <pre style="margin-top: 16px; padding: 12px; background: #020617; border-radius: 8px; border: 1px solid #1e293b; color: #38bdf8; font-size: 12px; overflow-x: auto;">${detailsStr}</pre>
        </div>
      `,
    });
  } catch (err) {
    console.warn("[SOC] Email alert failed:", err.message);
  }
}

/**
 * Record a structured security audit event to stdout, memory ring, and MongoDB.
 */
export async function logSecurityEvent({
  eventType,
  severity = "INFO",
  actor = {},
  request = null,
  ip = null,
  userAgent = null,
  endpoint = "",
  method = "",
  outcome = "SUCCESS",
  details = {},
  alert = false,
}) {
  const resolvedIp = ip || (request ? getClientIp(request) : "unknown");
  const resolvedUa =
    userAgent ||
    (request?.headers?.get?.("user-agent") || "").slice(0, 240);
  let resolvedEndpoint = endpoint;
  if (!resolvedEndpoint && request?.url) {
    try {
      resolvedEndpoint = new URL(request.url).pathname;
    } catch {
      resolvedEndpoint = "";
    }
  }
  const resolvedMethod = method || request?.method || "";

  const entry = {
    timestamp: new Date(),
    eventType: String(eventType || "UNKNOWN_EVENT"),
    severity,
    actor: {
      email: actor?.email ? String(actor.email).slice(0, 120) : "anonymous",
      role: actor?.role ? String(actor.role).slice(0, 40) : "guest",
    },
    ip: String(resolvedIp).slice(0, 80),
    userAgent: resolvedUa,
    endpoint: String(resolvedEndpoint).slice(0, 160),
    method: String(resolvedMethod).slice(0, 12),
    outcome,
    details: sanitizeDetails(details),
  };

  // 1. Structured JSON log for Vercel / SIEM log drains
  const logLine = JSON.stringify({
    soc: true,
    ts: entry.timestamp.toISOString(),
    severity: entry.severity,
    event: entry.eventType,
    outcome: entry.outcome,
    ip: entry.ip,
    endpoint: entry.endpoint,
    method: entry.method,
    actor: entry.actor,
    details: entry.details,
  });

  if (severity === "CRITICAL" || severity === "HIGH") {
    console.error(`[SOC] ${logLine}`);
  } else if (severity === "MEDIUM") {
    console.warn(`[SOC] ${logLine}`);
  } else {
    console.log(`[SOC] ${logLine}`);
  }

  // 2. Keep in-memory ring buffer fallback
  global.__rac_soc_ring.unshift({
    _id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
  });
  if (global.__rac_soc_ring.length > MAX_MEMORY_LOGS) {
    global.__rac_soc_ring.length = MAX_MEMORY_LOGS;
  }

  // 3. Persist to MongoDB asynchronously (never fail caller request if DB logging fails)
  try {
    await dbConnect();
    await SecurityAuditLog.create(entry);
  } catch (err) {
    console.warn("[SOC] MongoDB audit log write skipped:", err.message);
  }

  // 4. Real-time alert for HIGH / CRITICAL events
  if (alert || severity === "HIGH" || severity === "CRITICAL") {
    dispatchSocAlert(entry).catch(() => {});
  }
}

export function getMemorySocLogs(limit = 100) {
  return (global.__rac_soc_ring || []).slice(0, limit);
}
