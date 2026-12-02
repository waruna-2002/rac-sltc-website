import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { v2 as cloudinary } from "cloudinary";
import {
  getClientIp,
  checkServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";
import { validateUploadedFile } from "@/lib/fileValidation";
import { logSecurityEvent } from "@/lib/socLogger";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export const dynamic = "force-dynamic";

const MAX_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB max limit
const ALLOWED_EXTS = [".jpg", ".png", ".webp", ".pdf", ".gif", ".doc", ".docx"];

export async function POST(req) {
  try {
    const ip = getClientIp(req);
    const rateCheck = checkServerRateLimit(`upload-member-doc:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "UPLOAD_REJECTED",
        severity: "MEDIUM",
        request: req,
        outcome: "DENIED",
        details: { reason: "rate_limit", endpoint: "/api/upload/member-doc" },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many document upload attempts. Please wait a few minutes."
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, error: "No file was uploaded." },
        { status: 400 }
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: "File exceeds maximum allowed size of 15 MB." },
        { status: 400 }
      );
    }

    const originalName = file.name || "upload";
    const extension = path.extname(originalName).toLowerCase() || ".png";
    const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp", ".pdf", ".gif", ".doc", ".docx"];

    if (!allowedExtensions.includes(extension)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Unsupported file type. Please upload a PDF, document, or image (JPG, PNG, WEBP, PDF).",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const magicCheck = validateUploadedFile(buffer, originalName, ALLOWED_EXTS);
    if (!magicCheck.valid) {
      await logSecurityEvent({
        eventType: "UPLOAD_REJECTED",
        severity: "HIGH",
        request: req,
        outcome: "DENIED",
        details: { reason: magicCheck.error, fileName: originalName },
      });
      return NextResponse.json(
        { success: false, error: magicCheck.error },
        { status: 400 }
      );
    }

    // 1. Primary Storage: Cloudinary CDN
    if (
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_CLOUD_NAME !== "your_cloudinary_cloud_name" &&
      process.env.CLOUDINARY_API_KEY
    ) {
      try {
        const isDocOrPdf = [".pdf", ".doc", ".docx"].includes(magicCheck.detected.ext);
        const sanitizedBase = path
          .basename(originalName, extension)
          .replace(/[^a-zA-Z0-9-_]/g, "_")
          .slice(0, 30);

        const uploadResult = await new Promise((resolve, reject) => {
          cloudinary.uploader
            .upload_stream(
              {
                folder: "rotaract_sltc/member_slips",
                resource_type: isDocOrPdf ? "raw" : "image",
                public_id: `${Date.now()}_${sanitizedBase}${isDocOrPdf ? magicCheck.detected.ext : ""}`,
              },
              (error, result) => {
                if (error) reject(error);
                else resolve(result);
              }
            )
            .end(buffer);
        });

        return NextResponse.json({
          success: true,
          url: uploadResult.secure_url,
          fileName: originalName,
          fileSize: file.size,
          mimeType: magicCheck.detected.mime,
          provider: "cloudinary",
        });
      } catch (cloudErr) {
        console.warn("Cloudinary slip upload failed:", cloudErr.message);
      }
    }

    // 2. Fallback Storage: Private directory (never public/uploads/) served only to authenticated admins
    const privateBase =
      process.env.VERCEL === "1"
        ? path.join(os.tmpdir(), "rac_private_uploads")
        : path.join(process.cwd(), ".private_uploads");

    if (!fs.existsSync(privateBase)) {
      fs.mkdirSync(privateBase, { recursive: true });
    }

    const sanitizedBase = path
      .basename(originalName, extension)
      .replace(/[^a-zA-Z0-9-_]/g, "_")
      .slice(0, 40);
    const fileName = `${Date.now()}_${sanitizedBase}${magicCheck.detected.ext}`;
    const filePath = path.join(privateBase, fileName);

    await fs.promises.writeFile(filePath, buffer);
    const protectedUrl = `/api/upload/private?file=${encodeURIComponent(fileName)}`;

    return NextResponse.json({
      success: true,
      url: protectedUrl,
      fileName: originalName,
      fileSize: file.size,
      mimeType: magicCheck.detected.mime,
      provider: "private_fallback",
    });
  } catch (error) {
    console.error("Upload error in /api/upload/member-doc:", error);
    return NextResponse.json(
      { success: false, error: "Failed to upload file." },
      { status: 500 }
    );
  }
}
