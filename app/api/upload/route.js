import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import dbConnect from "@/lib/mongodb";
import Media from "@/models/Media";
import { requireAdmin } from "@/lib/serverAuth";
import { sanitizeInput } from "@/lib/security";
import { deleteCloudinaryFile } from "@/lib/cloudinaryCleanup";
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

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const ALLOWED_EXTS = [".jpg", ".png", ".webp", ".gif"];

// GET: Retrieve uploaded photos (Admin Only)
export async function GET(req) {
  const auth = await requireAdmin(req, ["super_admin", "project_editor"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    await dbConnect();
    const images = await Media.find({}).sort({ createdAt: -1 });
    return NextResponse.json({ success: true, data: images });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

// POST: Upload verified image to Cloudinary
export async function POST(req) {
  const auth = await requireAdmin(req, ["super_admin", "project_editor"]);
  const isAdmin = auth.authorized;

  if (!isAdmin) {
    const ip = getClientIp(req);
    const rateCheck = checkServerRateLimit(`upload-guest:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateCheck.allowed) {
      await logSecurityEvent({
        eventType: "UPLOAD_REJECTED",
        severity: "MEDIUM",
        request: req,
        outcome: "DENIED",
        details: { reason: "rate_limit", endpoint: "/api/upload" },
      });
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many upload requests. Please wait a moment."
      );
    }
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const rawTitle = formData.get("title") || "Untitled Project Photo";
    const rawAvenue = formData.get("avenue") || "General";
    const previousImageUrl =
      formData.get("previousImageUrl") || formData.get("oldImageUrl");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, error: "No valid image file uploaded." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the maximum allowed limit of 5 MB.`,
        },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid file format (${file.type || "unknown"}). Only JPEG, PNG, WEBP, and GIF images are permitted.`,
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const magicCheck = validateUploadedFile(buffer, file.name, ALLOWED_EXTS);
    if (!magicCheck.valid) {
      await logSecurityEvent({
        eventType: "UPLOAD_REJECTED",
        severity: "HIGH",
        actor: isAdmin ? { email: auth.email, role: auth.role } : undefined,
        request: req,
        outcome: "DENIED",
        details: { reason: magicCheck.error, fileName: file.name },
      });
      return NextResponse.json(
        { success: false, error: magicCheck.error },
        { status: 400 }
      );
    }

    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      process.env.CLOUDINARY_CLOUD_NAME === "your_cloudinary_cloud_name"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Cloudinary storage credentials are not configured.",
        },
        { status: 503 }
      );
    }

    const uploadResponse = await new Promise((resolve, reject) => {
      const uploadTimer = setTimeout(() => {
        reject(
          new Error(
            "Cloudinary CDN upload timed out after 35 seconds. Please check your network connection."
          )
        );
      }, 35000);

      cloudinary.uploader
        .upload_stream(
          {
            folder: "rotaract_sltc",
            resource_type: "image",
          },
          (error, result) => {
            clearTimeout(uploadTimer);
            if (error) reject(error);
            else resolve(result);
          }
        )
        .end(buffer);
    });

    const title = sanitizeInput(String(rawTitle));
    const avenue = sanitizeInput(String(rawAvenue));

    let newMedia = {
      title,
      imageUrl: uploadResponse.secure_url,
      publicId: uploadResponse.public_id,
      avenue,
    };

    if (isAdmin) {
      try {
        await dbConnect();
        const savedDoc = await Media.create({
          title,
          imageUrl: uploadResponse.secure_url,
          publicId: uploadResponse.public_id,
          avenue,
        });
        newMedia = savedDoc;
      } catch (dbErr) {
        console.warn(
          "MongoDB media registry note (Cloudinary upload succeeded):",
          dbErr.message
        );
      }
    }

    if (
      isAdmin &&
      previousImageUrl &&
      typeof previousImageUrl === "string" &&
      previousImageUrl.includes("res.cloudinary.com")
    ) {
      deleteCloudinaryFile(previousImageUrl).catch((err) =>
        console.warn("[Upload Auto-Cleanup] Previous image deletion note:", err.message)
      );
      try {
        await Media.findOneAndDelete({ imageUrl: previousImageUrl });
      } catch {
        // non-blocking
      }
    }

    return NextResponse.json(
      {
        success: true,
        url: uploadResponse.secure_url,
        imageUrl: uploadResponse.secure_url,
        data: newMedia,
        message: "Image uploaded successfully.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/upload error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process image upload." },
      { status: 500 }
    );
  }
}

// DELETE: Remove image from Cloudinary and MongoDB (Admin Only)
export async function DELETE(req) {
  const auth = await requireAdmin(req, ["super_admin", "project_editor"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Missing media ID." },
        { status: 400 }
      );
    }

    await dbConnect();
    const media = await Media.findById(id);
    if (!media) {
      return NextResponse.json(
        { success: false, error: "Media item not found." },
        { status: 404 }
      );
    }

    if (media.publicId && process.env.CLOUDINARY_API_KEY) {
      try {
        await cloudinary.uploader.destroy(media.publicId);
      } catch (cloudErr) {
        console.warn("Cloudinary asset deletion note:", cloudErr.message);
      }
    }

    await Media.findByIdAndDelete(id);

    await logSecurityEvent({
      eventType: "MEDIA_DELETED",
      severity: "INFO",
      actor: { email: auth.email, role: auth.role },
      request: req,
      outcome: "SUCCESS",
      details: { mediaId: id },
    });

    return NextResponse.json({
      success: true,
      message: "Media deleted from Cloudinary and database.",
    });
  } catch (error) {
    console.error("DELETE /api/upload error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete media." },
      { status: 500 }
    );
  }
}
