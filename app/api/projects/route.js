import { memoryStore } from "@/lib/memoryStore";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import Project from "@/models/Project";
import { getSession } from "@/lib/serverAuth";
import {
  getClientIp,
  checkServerRateLimit,
  rateLimitExceededResponse,
} from "@/lib/serverRateLimit";
import { sanitizeInput, sanitizeUrl } from "@/lib/security";

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// GET /api/projects - Retrieve projects
export async function GET(request) {
  const session = await getSession(request);
  const isAdmin = session.authenticated;
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const avenue = searchParams.get("avenue");
  const rawSearch = searchParams.get("search");
  const search = rawSearch ? rawSearch.trim().slice(0, 100) : "";

  try {
    await dbConnect();

    const query = {};
    if (isAdmin && status === "all") {
      // Admin requested all projects
    } else if (isAdmin && status) {
      query.status = status;
    } else {
      // Public visitors only see approved projects
      query.status = "approved";
    }
    if (avenue && avenue !== "All") {
      query.avenue = avenue;
    }
    if (search) {
      const safeRegex = escapeRegex(search);
      query.$or = [
        { title: { $regex: safeRegex, $options: "i" } },
        { description: { $regex: safeRegex, $options: "i" } },
        { avenue: { $regex: safeRegex, $options: "i" } },
      ];
    }

    const projects = await Project.find(query).sort({ createdAt: -1 });

    const sanitized = projects.map((p) => {
      const obj = p.toObject ? p.toObject() : { ...p };
      if (!isAdmin) {
        delete obj.proposalPdf;
        delete obj.proposalPdfName;
        delete obj.proposalDriveLink;
        delete obj.reportPdf;
        delete obj.reportPdfName;
        delete obj.reportDriveLink;
      }
      return obj;
    });

    return NextResponse.json({
      success: true,
      count: sanitized.length,
      data: sanitized,
    });
  } catch (error) {
    console.error("GET /api/projects error:", error);
    let filtered = memoryStore.projects || [];

    if (isAdmin && status === "all") {
      // return all
    } else if (isAdmin && status) {
      filtered = filtered.filter((p) => p.status === status);
    } else {
      filtered = filtered.filter((p) => (p.status || "approved") === "approved");
    }
    if (avenue && avenue !== "All") {
      filtered = filtered.filter((p) => p.avenue === avenue);
    }
    if (search) {
      const lowerSearch = search.toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(lowerSearch) ||
          p.description.toLowerCase().includes(lowerSearch)
      );
    }

    const sanitizedFallback = filtered.map((p) => {
      const obj = { ...p };
      if (!isAdmin) {
        delete obj.proposalPdf;
        delete obj.proposalPdfName;
        delete obj.proposalDriveLink;
        delete obj.reportPdf;
        delete obj.reportPdfName;
        delete obj.reportDriveLink;
      }
      return obj;
    });

    return NextResponse.json({
      success: true,
      count: sanitizedFallback.length,
      data: sanitizedFallback,
      fallback: true,
    });
  }
}

// POST /api/projects - Create/Submit a project
export async function POST(request) {
  const session = await getSession(request);
  const isAdmin = session.authenticated;

  if (!isAdmin) {
    const ip = getClientIp(request);
    const rateCheck = checkServerRateLimit(`project_sub:${ip}`, {
      limit: 5,
      windowMs: 30 * 60 * 1000,
    });

    if (!rateCheck.allowed) {
      return rateLimitExceededResponse(
        rateCheck.resetInSeconds,
        "Too many project proposals submitted from your IP."
      );
    }
  }

  const body = await request.json().catch(() => ({}));
  const {
    title,
    avenue,
    date,
    impact,
    description,
    fullDescription,
    image,
    images,
    driveLink,
    proposalDriveLink,
    reportDriveLink,
    proposalPdf,
    proposalPdfName,
    reportPdf,
    reportPdfName,
    projectChair,
    projectSecretary,
    projectTreasurer,
    videoUrl,
    submittedBy,
    organizers,
    highlights,
    status,
  } = body;

  if (!title || !description) {
    return NextResponse.json(
      { success: false, error: "Title and description are required fields." },
      { status: 400 }
    );
  }

  if (!driveLink || !driveLink.trim()) {
    return NextResponse.json(
      {
        success: false,
        error: "Google Drive link (Photos & Videos folder) is required.",
      },
      { status: 400 }
    );
  }

  const cleanSlug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "") + `-${Date.now().toString().slice(-4)}`;

  const rawPrimaryImage = image || (images && images[0]) || "";
  const primaryImage = rawPrimaryImage ? sanitizeUrl(rawPrimaryImage) : "";
  const galleryImages =
    images && images.length > 0
      ? images.slice(0, 3).map((img) => sanitizeUrl(String(img)))
      : primaryImage
      ? [primaryImage]
      : [];

  const verifiedStatus = isAdmin ? status || "approved" : "pending";

  try {
    await dbConnect();
    const newProject = await Project.create({
      title: sanitizeInput(title.trim()),
      slug: cleanSlug,
      avenue: sanitizeInput(avenue || "Community Service Avenue"),
      date: date || new Date().toISOString().split("T")[0],
      impact: sanitizeInput(impact || "Community Impact"),
      description: sanitizeInput(description.trim()),
      fullDescription: sanitizeInput(fullDescription || description),
      submittedBy: sanitizeInput(
        submittedBy || (isAdmin ? session.role : "Anonymous Rotaractor")
      ),
      image: primaryImage || galleryImages[0] || "",
      images: galleryImages,
      driveLink: sanitizeUrl(driveLink.trim()),
      proposalDriveLink: proposalDriveLink
        ? sanitizeUrl(proposalDriveLink.trim())
        : "",
      reportDriveLink: reportDriveLink
        ? sanitizeUrl(reportDriveLink.trim())
        : "",
      proposalPdf: proposalPdf ? sanitizeUrl(proposalPdf) : "",
      proposalPdfName: sanitizeInput(proposalPdfName || ""),
      reportPdf: reportPdf ? sanitizeUrl(reportPdf) : "",
      reportPdfName: sanitizeInput(reportPdfName || ""),
      projectChair: sanitizeInput(projectChair || ""),
      projectSecretary: sanitizeInput(projectSecretary || ""),
      projectTreasurer: sanitizeInput(projectTreasurer || ""),
      videoUrl: videoUrl ? sanitizeUrl(videoUrl) : "",
      status: verifiedStatus,
      organizers: sanitizeInput(
        organizers ||
          (projectChair ? `Chair: ${projectChair}` : "Rotaract SLTC Member")
      ),
      highlights:
        highlights && highlights.length > 0
          ? highlights.map((h) => sanitizeInput(String(h)))
          : ["Community Engagement Initiative"],
    });

    return NextResponse.json(
      {
        success: true,
        message: isAdmin
          ? "Project created successfully."
          : "Project proposal submitted successfully for executive board review.",
        data: newProject,
      },
      { status: 201 }
    );
  } catch (error) {
    console.warn("POST /api/projects DB fallback mode:", error.message);
    const nowId = "proj_" + Date.now();
    const fallbackCreated = {
      _id: nowId,
      id: nowId,
      slug: cleanSlug,
      title: sanitizeInput(title.trim()),
      avenue: sanitizeInput(avenue || "Community Service Avenue"),
      date: date || new Date().toISOString().split("T")[0],
      impact: sanitizeInput(impact || "Community Impact"),
      description: sanitizeInput(description.trim()),
      fullDescription: sanitizeInput(fullDescription || description),
      submittedBy: sanitizeInput(
        submittedBy || (isAdmin ? session.role : "Anonymous Rotaractor")
      ),
      image: primaryImage,
      images: galleryImages,
      videoUrl: videoUrl ? sanitizeUrl(videoUrl) : "",
      status: verifiedStatus,
      organizers: sanitizeInput(organizers || "Rotaract SLTC Member"),
      highlights:
        highlights && highlights.length > 0
          ? highlights.map((h) => sanitizeInput(String(h)))
          : ["Community Initiative"],
      createdAt: new Date().toISOString(),
    };

    memoryStore.projects.unshift(fallbackCreated);

    return NextResponse.json(
      {
        success: true,
        message: isAdmin
          ? "Project created successfully."
          : "Project proposal submitted successfully for executive board review.",
        data: fallbackCreated,
        fallback: true,
      },
      { status: 201 }
    );
  }
}
