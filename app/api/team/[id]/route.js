import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import TeamMember from "@/models/TeamMember";
import { requireAdmin } from "@/lib/serverAuth";
import { sanitizeInput, sanitizeUrl } from "@/lib/security";
import { deleteCloudinaryFile } from "@/lib/cloudinaryCleanup";
import { logSecurityEvent } from "@/lib/socLogger";

export async function PATCH(request, { params }) {
  const auth = await requireAdmin(request, ["super_admin", "project_editor"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  if (!id || id === "undefined" || !mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { success: false, error: "Valid Member ID is required." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const updateData = {};

    const allowedKeys = new Set([
      "name",
      "role",
      "category",
      "avenue",
      "avenues",
      "faculty",
      "image",
      "bio",
      "email",
      "achievements",
      "linkedin",
      "instagram",
      "order",
    ]);

    for (const [key, value] of Object.entries(body)) {
      if (!allowedKeys.has(key)) continue;

      if (key === "linkedin") {
        const raw = value ? String(value).trim() : "";
        const valid =
          raw &&
          raw !== "https://linkedin.com" &&
          raw !== "https://www.linkedin.com" &&
          raw !== "#";
        updateData[key] = valid ? sanitizeUrl(raw) : "";
      } else if (key === "instagram") {
        const raw = value ? String(value).trim() : "";
        const valid =
          raw &&
          raw !== "https://instagram.com" &&
          raw !== "https://www.instagram.com" &&
          raw !== "#";
        updateData[key] = valid ? sanitizeUrl(raw) : "";
      } else if (key === "image") {
        updateData[key] = value ? sanitizeUrl(value) : "";
      } else if (key === "achievements" || key === "avenues") {
        updateData[key] = Array.isArray(value) ? value.map(sanitizeInput) : [];
      } else if (key === "order") {
        updateData[key] = Number.isFinite(Number(value)) ? Number(value) : 0;
      } else if (typeof value === "string") {
        updateData[key] = sanitizeInput(value);
      }
    }

    await dbConnect();
    const existing = await TeamMember.findById(id);
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Team member not found." },
        { status: 404 }
      );
    }

    if (updateData.image && existing.image && existing.image !== updateData.image) {
      deleteCloudinaryFile(existing.image).catch((err) =>
        console.warn("[Team Auto-Cleanup] Previous photo deletion note:", err.message)
      );
    }

    const updated = await TeamMember.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true }
    );

    await logSecurityEvent({
      eventType: "TEAM_MODIFIED",
      severity: "INFO",
      actor: { email: auth.email, role: auth.role },
      request,
      outcome: "SUCCESS",
      details: { action: "update", memberId: id },
    });

    return NextResponse.json({
      success: true,
      message: "Team member updated in MongoDB Atlas cloud database successfully.",
      data: updated,
    });
  } catch (error) {
    console.error("PATCH /api/team/[id] error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update team member." },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  const auth = await requireAdmin(request, ["super_admin", "project_editor"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { id } = await params;
  if (!id || id === "undefined" || !mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json(
      { success: false, error: "Valid Member ID is required." },
      { status: 400 }
    );
  }

  try {
    await dbConnect();
    const existing = await TeamMember.findById(id);

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Team member not found." },
        { status: 404 }
      );
    }

    if (existing.image) {
      deleteCloudinaryFile(existing.image).catch((err) =>
        console.warn("[Team Auto-Cleanup] Photo deletion note:", err.message)
      );
    }

    const deleted = await TeamMember.findByIdAndDelete(id);

    await logSecurityEvent({
      eventType: "TEAM_MODIFIED",
      severity: "MEDIUM",
      actor: { email: auth.email, role: auth.role },
      request,
      outcome: "SUCCESS",
      details: { action: "delete", memberId: id, memberName: existing.name },
    });

    return NextResponse.json({
      success: true,
      message: "Team member and photo permanently removed from cloud.",
      data: deleted,
    });
  } catch (error) {
    console.error("DELETE /api/team/[id] error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete team member." },
      { status: 500 }
    );
  }
}
