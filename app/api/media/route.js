import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import MediaPost from "@/models/MediaPost";
import { getSession } from "@/lib/serverAuth";
import { sanitizeInput, sanitizeUrl } from "@/lib/security";
import { memoryStore } from "@/lib/memoryStore";
import initialMediaItems from "@/data/media.json";
import {
  getClientIp,
  checkServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";

if (!Array.isArray(memoryStore.media) || memoryStore.media.length === 0) {
  memoryStore.media = [...initialMediaItems];
}

// GET /api/media - Public receives approved posts only (without authorEmail); Admin receives all
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const statusParam = searchParams.get("status");
  const typeParam = searchParams.get("type");

  const session = await getSession(request);
  const isAdmin =
    session?.authenticated &&
    ["super_admin", "project_editor"].includes(session.role);

  try {
    await dbConnect();
    const query = {};
    if (isAdmin && statusParam === "all") {
      // Admin requested all statuses
    } else if (isAdmin && statusParam) {
      query.status = statusParam;
    } else {
      query.status = "approved";
    }

    if (typeParam && typeParam !== "all") {
      query.type = typeParam;
    }

    const items = await MediaPost.find(query).sort({ createdAt: -1 });
    const safeItems = items.map((doc) => {
      const obj = doc.toObject ? doc.toObject() : { ...doc };
      if (!isAdmin) delete obj.authorEmail;
      return obj;
    });

    return NextResponse.json({
      success: true,
      count: safeItems.length,
      data: safeItems,
    });
  } catch (error) {
    console.warn("GET /api/media fallback mode:", error.message);
    let fallbackItems = memoryStore.media || initialMediaItems;

    if (isAdmin && statusParam === "all") {
      // keep all
    } else if (isAdmin && statusParam) {
      fallbackItems = fallbackItems.filter((m) => m.status === statusParam);
    } else {
      fallbackItems = fallbackItems.filter(
        (m) => m.status === "approved" || !m.status
      );
    }

    if (typeParam && typeParam !== "all") {
      fallbackItems = fallbackItems.filter((m) => m.type === typeParam);
    }

    const safeFallback = fallbackItems.map((item) => {
      const obj = { ...item };
      if (!isAdmin) delete obj.authorEmail;
      return obj;
    });

    return NextResponse.json({
      success: true,
      count: safeFallback.length,
      data: safeFallback,
      fallback: true,
    });
  }
}

// POST /api/media - Submit a new Blog or Article
export async function POST(request) {
  try {
    const session = await getSession(request);
    const isUserAdmin =
      session?.authenticated &&
      ["super_admin", "project_editor"].includes(session.role);

    if (!isUserAdmin) {
      const ip = getClientIp(request);
      const rateCheck = checkServerRateLimit(`media-submit:${ip}`, {
        limit: 8,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateCheck.allowed) {
        return rateLimitExceededResponse(
          rateCheck.resetInSeconds,
          "Too many media submissions. Please wait a moment."
        );
      }
    }

    const body = await request.json();
    const {
      title,
      type = "blog",
      author,
      authorRole = "Club Member",
      authorEmail = "",
      avenue = "General",
      image,
      summary,
      content,
      readTime = "4 min read",
      size,
      issue,
      fileUrl,
      status,
    } = body;

    if (!title || !author || !summary) {
      return NextResponse.json(
        { success: false, error: "Title, Author, and Summary are required." },
        { status: 400 }
      );
    }

    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)+/g, "") || `media-${Date.now()}`;

    const verifiedStatus = isUserAdmin ? status || "approved" : "pending";

    const mediaDoc = {
      title: sanitizeInput(title),
      slug,
      type: sanitizeInput(type),
      author: sanitizeInput(author),
      authorRole: sanitizeInput(authorRole),
      authorEmail: authorEmail ? sanitizeInput(authorEmail) : "",
      avenue: sanitizeInput(avenue),
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      }),
      readTime: sanitizeInput(readTime),
      image: sanitizeUrl(image || "/images/projects/project1.jpg"),
      summary: sanitizeInput(summary),
      content: sanitizeInput(content || ""),
      size: size ? sanitizeInput(size) : "",
      issue: issue ? sanitizeInput(issue) : "",
      fileUrl: fileUrl ? sanitizeUrl(fileUrl) : "",
      status: verifiedStatus,
      createdAt: new Date().toISOString(),
    };

    try {
      await dbConnect();
      const created = await MediaPost.create(mediaDoc);

      if (!Array.isArray(memoryStore.media)) memoryStore.media = [];
      memoryStore.media.unshift(created.toObject ? created.toObject() : created);

      return NextResponse.json(
        {
          success: true,
          message:
            verifiedStatus === "pending"
              ? "Story submitted successfully! Our editorial board will review and approve it soon."
              : "Publication created and published live successfully!",
          data: created,
        },
        { status: 201 }
      );
    } catch (dbErr) {
      console.warn("DB unavailable, saving to memoryStore:", dbErr.message);
      const fallbackItem = {
        _id: `media_${Date.now()}`,
        id: `media_${Date.now()}`,
        ...mediaDoc,
      };

      if (!Array.isArray(memoryStore.media)) memoryStore.media = [];
      memoryStore.media.unshift(fallbackItem);

      return NextResponse.json(
        {
          success: true,
          message:
            verifiedStatus === "pending"
              ? "Story submitted successfully! Our editorial board will review and approve it soon."
              : "Publication created and published live successfully!",
          data: fallbackItem,
          fallback: true,
        },
        { status: 201 }
      );
    }
  } catch (error) {
    console.error("POST /api/media error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to submit media" },
      { status: 500 }
    );
  }
}
