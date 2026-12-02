import mongoose from "mongoose";

const SecurityAuditLogSchema = new mongoose.Schema(
  {
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
    eventType: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    severity: {
      type: String,
      enum: ["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"],
      default: "INFO",
      index: true,
    },
    actor: {
      email: { type: String, default: "anonymous" },
      role: { type: String, default: "guest" },
    },
    ip: {
      type: String,
      default: "unknown",
      index: true,
    },
    userAgent: {
      type: String,
      default: "",
    },
    endpoint: {
      type: String,
      default: "",
    },
    method: {
      type: String,
      default: "",
    },
    outcome: {
      type: String,
      enum: ["SUCCESS", "DENIED", "FAILURE", "ERROR"],
      default: "SUCCESS",
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: false,
  }
);

// Automatically expire audit logs after 180 days to prevent unbounded DB growth
SecurityAuditLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 });

export default mongoose.models.SecurityAuditLog ||
  mongoose.model("SecurityAuditLog", SecurityAuditLogSchema);
