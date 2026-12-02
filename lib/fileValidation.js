import path from "node:path";

/**
 * Validate uploaded binary buffers using magic bytes (file signatures),
 * preventing spoofed extensions or Content-Type headers.
 */
export function detectFileSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: ".png", mime: "image/png", category: "image" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: ".jpg", mime: "image/jpeg", category: "image" };
  }

  // GIF87a / GIF89a: 47 49 46 38
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return { ext: ".gif", mime: "image/gif", category: "image" };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: ".webp", mime: "image/webp", category: "image" };
  }

  // PDF: %PDF-
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { ext: ".pdf", mime: "application/pdf", category: "doc" };
  }

  // Legacy DOC (OLE2 Compound File): D0 CF 11 E0 A1 B1 1A E1
  if (
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1
  ) {
    return { ext: ".doc", mime: "application/msword", category: "doc" };
  }

  // DOCX (OOXML ZIP container): PK\x03\x04
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return {
      ext: ".docx",
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      category: "doc",
    };
  }

  return null;
}

export function validateUploadedFile(buffer, originalName, allowedExts) {
  const sig = detectFileSignature(buffer);
  if (!sig) {
    return {
      valid: false,
      error: "File content signature is unrecognized or potentially unsafe.",
    };
  }

  const ext = path.extname(originalName || "").toLowerCase();
  const normalizedExt = ext === ".jpeg" ? ".jpg" : ext;

  if (!allowedExts.includes(sig.ext)) {
    return {
      valid: false,
      error: `Detected file type (${sig.ext}) is not permitted.`,
    };
  }

  // Ensure claimed extension (if provided) matches actual magic-byte signature
  if (normalizedExt && normalizedExt !== sig.ext) {
    return {
      valid: false,
      error: `File extension (${ext}) does not match actual file content (${sig.ext}).`,
    };
  }

  return { valid: true, detected: sig };
}
