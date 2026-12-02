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

export async function POST(req) {
  try {
    const ip = getClientIp(req);
    const rateCheck = checkServerRateLimit(`upload-project-doc:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "UPLOAD_REJECTED",
        severity: "MEDIUM",
        request: req,
        outcome: "DENIED",
        details: { reason: "rate_limit", endpoint: "/api/upload/project-doc" },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many PDF upload attempts. Please wait a few minutes."
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const rawDocType = String(formData.get("docType") || "project_doc");
    const docType = ["proposal", "report", "project_doc"].includes(rawDocType)
      ? rawDocType
      : "project_doc";

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, error: "No PDF file was provided." },
        { status: 400 }
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: "PDF file exceeds the maximum limit of 15 MB." },
        { status: 400 }
      );
    }

    const originalName = file.name || `${docType}.pdf`;
    const extension = path.extname(originalName).toLowerCase();

    if (extension !== ".pdf" && file.type !== "application/pdf") {
      return NextResponse.json(
        {
          success: false,
          error: "Only PDF documents (.pdf) are allowed for Project Proposals and Reports.",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const magicCheck = validateUploadedFile(buffer, originalName, [".pdf"]);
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

    if (
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_CLOUD_NAME !== "your_cloudinary_cloud_name" &&
      process.env.CLOUDINARY_API_KEY
    ) {
      try {
        const sanitizedBase = path
          .basename(originalName, extension)
          .replace(/[^a-zA-Z0-9-_]/g, "_")
          .slice(0, 35);

        const uploadResult = await new Promise((resolve, reject) => {
          cloudinary.uploader
            .upload_stream(
              {
                folder: `rotaract_sltc/project_docs/${docType}`,
                resource_type: "raw",
                public_id: `${Date.now()}_${sanitizedBase}.pdf`,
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
          provider: "cloudinary",
        });
      } catch (cloudErr) {
        console.warn("Cloudinary project doc upload failed:", cloudErr.message);
      }
    }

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
    const fileName = `${Date.now()}_${docType}_${sanitizedBase}.pdf`;
    const filePath = path.join(privateBase, fileName);

    await fs.promises.writeFile(filePath, buffer);
    const protectedUrl = `/api/upload/private?file=${encodeURIComponent(fileName)}`;

    return NextResponse.json({
      success: true,
      url: protectedUrl,
      fileName: originalName,
      fileSize: file.size,
      provider: "private_fallback",
    });
  } catch (error) {
    console.error("Upload error in /api/upload/project-doc:", error);
    return NextResponse.json(
      { success: false, error: "Failed to upload project document." },
      { status: 500 }
    );
  }
}
