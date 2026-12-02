import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";
import { requireAdmin } from "@/lib/serverAuth";

const MIME_MAP = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export async function GET(request) {
  const auth = await requireAdmin(request, ["super_admin", "project_editor"]);
  if (!auth.authorized) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const rawName = searchParams.get("file") || "";
  const safeName = path.basename(rawName);

  if (!safeName || safeName !== rawName || safeName.includes("..")) {
    return NextResponse.json({ success: false, error: "Invalid file name." }, { status: 400 });
  }

  const privateBase =
    process.env.VERCEL === "1"
      ? path.join(os.tmpdir(), "rac_private_uploads")
      : path.join(process.cwd(), ".private_uploads");

  const resolved = path.resolve(privateBase, safeName);
  if (!resolved.startsWith(path.resolve(privateBase) + path.sep)) {
    return NextResponse.json({ success: false, error: "Invalid path." }, { status: 400 });
  }

  if (!fs.existsSync(resolved)) {
    return NextResponse.json({ success: false, error: "File not found." }, { status: 404 });
  }

  const ext = path.extname(safeName).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";
  const fileBuffer = await fs.promises.readFile(resolved);

  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
