"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Trash2,
  Activity,
  Lock,
  AlertTriangle,
  Laptop,
  Database,
} from "lucide-react";

const SEVERITY_STYLES = {
  CRITICAL: "bg-red-500/20 text-red-300 border-red-500/40",
  HIGH: "bg-orange-500/20 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  LOW: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  INFO: "bg-slate-700/40 text-slate-300 border-slate-600/40",
};

export default function SocSecurityPanel({ showToast }) {
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState({
    high24h: 0,
    failedLogins24h: 0,
    lockouts24h: 0,
    totalReturned: 0,
  });
  const [securityState, setSecurityState] = useState({
    email: "",
    tokenVersion: 1,
    passwordChangedAt: null,
    trustedDevices: [],
  });
  const [health, setHealth] = useState({ status: "checking", db: "checking", latencyMs: 0 });
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);

  const loadSocData = useCallback(async () => {
    setLoading(true);
    try {
      const qs =
        severityFilter !== "ALL" ? `?severity=${encodeURIComponent(severityFilter)}` : "";
      const [socRes, healthRes] = await Promise.all([
        fetch(`/api/soc/logs${qs}`, { credentials: "include", cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);

      if (socRes.ok) {
        const data = await socRes.json();
        if (data.success) {
          setLogs(data.logs || []);
          setStats(data.stats || {});
          setSecurityState(data.securityState || {});
        }
      }
      if (healthRes) {
        const hData = await healthRes.json().catch(() => ({}));
        setHealth({
          status: hData.status || "degraded",
          db: hData.db || "fallback",
          latencyMs: hData.latencyMs || 0,
        });
      }
    } catch (err) {
      console.error("SOC load error:", err);
      showToast?.("Failed to load SOC telemetry", "error");
    } finally {
      setLoading(false);
    }
  }, [severityFilter, showToast]);

  useEffect(() => {
    loadSocData();
  }, [loadSocData]);

  const handleRevokeDevice = async (deviceId) => {
    setActionBusy(true);
    try {
      const res = await fetch("/api/soc/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "revoke_device", deviceId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast?.(data.message || "Trusted device revoked", "success");
        await loadSocData();
      } else {
        showToast?.(data.error || "Failed to revoke device", "error");
      }
    } catch {
      showToast?.("Network error revoking device", "error");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setActionBusy(true);
    try {
      const res = await fetch("/api/soc/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "revoke_all_sessions" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast?.(data.message || "All sessions revoked", "success");
        window.location.reload();
      } else {
        showToast?.(data.error || "Failed to revoke sessions", "error");
      }
    } catch {
      showToast?.("Network error revoking sessions", "error");
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-6 rounded-2xl bg-[#0c1017] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-400 mb-1">
            <ShieldAlert size={16} />
            <span>Security Operations Center (SOC)</span>
          </div>
          <h2 className="text-xl font-extrabold text-white">
            Threat Telemetry, Audit Logs & Session Control
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Real-time audit trail of authentication events, unauthorized probes, PII exports, and active trusted admin devices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadSocData}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleRevokeAllSessions}
            disabled={actionBusy}
            className="px-4 py-2 rounded-xl bg-red-600/90 hover:bg-red-600 text-xs font-bold text-white flex items-center gap-2 cursor-pointer shadow-lg shadow-red-600/20"
          >
            <Lock size={14} />
            <span>Revoke All Sessions</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#0c1017] border border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>24h High / Critical Alerts</span>
            <AlertTriangle size={16} className="text-orange-400" />
          </div>
          <p className="text-2xl font-black text-white">{stats.high24h ?? 0}</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#0c1017] border border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>24h Failed Logins</span>
            <ShieldAlert size={16} className="text-rose-400" />
          </div>
          <p className="text-2xl font-black text-white">{stats.failedLogins24h ?? 0}</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#0c1017] border border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>24h IP Lockouts (429)</span>
            <Activity size={16} className="text-amber-400" />
          </div>
          <p className="text-2xl font-black text-white">{stats.lockouts24h ?? 0}</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#0c1017] border border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Database & Health</span>
            <Database
              size={16}
              className={health.db === "connected" ? "text-emerald-400" : "text-amber-400"}
            />
          </div>
          <p className="text-sm font-bold text-white uppercase">
            {health.status} ({health.db})
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Latency: {health.latencyMs}ms • Token v{securityState.tokenVersion ?? 1}
          </p>
        </div>
      </div>

      {/* Trusted Devices */}
      <div className="p-6 rounded-2xl bg-[#0c1017] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Laptop size={16} className="text-cyan-400" />
            <span>Authorized Trusted Admin Devices ({securityState.trustedDevices?.length || 0})</span>
          </h3>
        </div>

        {!securityState.trustedDevices || securityState.trustedDevices.length === 0 ? (
          <p className="text-xs text-slate-400">No trusted devices registered.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {securityState.trustedDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-mono text-white truncate">
                    ID: {dev.deviceId}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    IP: <span className="text-slate-200 font-mono">{dev.ip || "unknown"}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {dev.userAgent || "Unknown Browser"}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Last Active: {dev.lastActiveAt ? new Date(dev.lastActiveAt).toLocaleString() : "N/A"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRevokeDevice(dev.deviceId)}
                  disabled={actionBusy}
                  className="px-3 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-800 text-rose-200 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>Revoke</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Log Stream */}
      <div className="p-6 rounded-2xl bg-[#0c1017] border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck size={16} className="text-emerald-400" />
            <span>Security Audit Log ({logs.length})</span>
          </h3>

          <div className="flex flex-wrap gap-1.5">
            {["ALL", "CRITICAL", "HIGH", "MEDIUM", "INFO"].map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer border transition-all ${
                  severityFilter === sev
                    ? "bg-[#e6007e] text-white border-[#e6007e]"
                    : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                <th className="py-2.5 pr-3">Time</th>
                <th className="py-2.5 pr-3">Severity</th>
                <th className="py-2.5 pr-3">Event</th>
                <th className="py-2.5 pr-3">Outcome</th>
                <th className="py-2.5 pr-3">Source IP</th>
                <th className="py-2.5 pr-3">Actor / Endpoint</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No security events recorded yet for this filter.
                  </td>
                </tr>
              ) : (
                logs.map((log, idx) => (
                  <tr key={log._id || idx} className="hover:bg-slate-900/40">
                    <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap font-mono text-[11px]">
                      {log.timestamp ? new Date(log.timestamp).toLocaleString() : "-"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          SEVERITY_STYLES[log.severity] || SEVERITY_STYLES.INFO
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-white font-semibold">
                      {log.eventType}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`text-[11px] font-bold ${
                          log.outcome === "SUCCESS"
                            ? "text-emerald-400"
                            : log.outcome === "DENIED"
                            ? "text-rose-400"
                            : "text-amber-400"
                        }`}
                      >
                        {log.outcome}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">
                      {log.ip || "-"}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">
                      <div className="font-medium">{log.actor?.email || "anonymous"}</div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {log.method} {log.endpoint}
                      </div>
                    </td>
                    <td className="py-2.5 text-[11px] font-mono text-slate-400 max-w-xs truncate">
                      {log.details && Object.keys(log.details).length > 0
                        ? JSON.stringify(log.details)
                        : "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
