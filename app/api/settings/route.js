import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import SiteSetting from "@/models/SiteSetting";
import { requireAdmin } from "@/lib/serverAuth";
import { sanitizeInput, sanitizeUrl } from "@/lib/security";
import { logSecurityEvent } from "@/lib/socLogger";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const defaultSiteContent = {
  heroTitle: "ROTARACT CLUB OF SLTC",
  heroSubtitle: "Ignite Potential • Inspire Impact • Serve with Passion",
  districtBadge: "Rotaract District 3220 • Sri Lanka & Maldives",
  heroButtonText: "JOIN US NOW",
  heroBackgroundImage: "",

  whoWeAreTitle: "Empowering Leaders, Transforming Communities.",
  whoWeAreDescription:
    "The Rotaract Club of SLTC brings together passionate undergraduates dedicated to leadership, tech innovation, and humanitarian service. Based at SLTC Research University, we empower students to lead meaningful community initiatives and cultivate high-impact skills.",
  whoWeAreImage: "",
  missionText:
    "To foster responsible youth leadership through impactful service above self.",
  visionText:
    "Building an inspired university community dedicated to social impact.",

  aboutHistory:
    "Chartered under Rotary International District 3220, the Rotaract Club of SLTC Research University has grown into one of the most vibrant youth organizations in Sri Lanka. Our members drive sustainable development, professional skill enhancement, and youth empowerment.",
  charterYear: "2020",
  parentRotaryClub: "Rotary Club of Colombo West",

  address: "SLTC Research University, Ingiriya Road, Padukka, Sri Lanka",
  email: "rotaractclub@sltc.ac.lk",
  phone: "+94 77 123 4567",
  facebookUrl: "https://www.facebook.com/share/19mguwo9sP/",
  instagramUrl:
    "https://www.instagram.com/rotaract_sltc?mdxt=dzl0cHJwNGJzejE0",
  linkedinUrl: "",
  youtubeUrl: "",

  newsletterTitle: "Rotaract SLTC Official Quarterly Gazette",
  newsletterLink: "https://rotaract.sltc.ac.lk/gazette.pdf",

  festivalModeEnabled: false,
  festivalType: "christmas",
  festivalSnowEnabled: true,
  festivalBannerEnabled: true,
  festivalGreetingText:
    "🎄 Season's Greetings from Rotaract Club of SLTC! Wishing you a Merry Christmas & a Joyous New Year! ✨",
};

export async function GET() {
  try {
    await dbConnect();

    const noCacheHeaders = {
      "Cache-Control":
        "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
    };

    const record = await SiteSetting.findOne({ key: "global_site_content" });
    if (record && record.content && Object.keys(record.content).length > 0) {
      return NextResponse.json(
        {
          success: true,
          data: { ...defaultSiteContent, ...record.content },
          source: "database",
        },
        { headers: noCacheHeaders }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: defaultSiteContent,
        source: "default",
      },
      { headers: noCacheHeaders }
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: true,
        data: defaultSiteContent,
        source: "fallback",
        error: error.message,
      },
      {
        headers: {
          "Cache-Control":
            "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
        },
      }
    );
  }
}

export async function POST(request) {
  const auth = await requireAdmin(request, ["super_admin"]);
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const rawContent = await request.json();

    if (!rawContent || typeof rawContent !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid content payload." },
        { status: 400 }
      );
    }

    const sanitized = {};
    for (const [key, value] of Object.entries(rawContent)) {
      if (key.startsWith("$") || key === "__proto__" || key === "constructor") {
        continue;
      }
      if (typeof value === "string") {
        if (
          key.toLowerCase().includes("url") ||
          key.toLowerCase().includes("link") ||
          key.toLowerCase().includes("image") ||
          key.toLowerCase().includes("photo")
        ) {
          sanitized[key] = sanitizeUrl(value);
        } else {
          sanitized[key] = sanitizeInput(value);
        }
      } else {
        sanitized[key] = value;
      }
    }

    await dbConnect();

    const existing = await SiteSetting.findOne({ key: "global_site_content" });
    const existingContent =
      existing && existing.content && typeof existing.content === "object"
        ? existing.content.toObject
          ? existing.content.toObject()
          : existing.content
        : {};

    const mergedContent = { ...existingContent, ...sanitized };

    const updated = await SiteSetting.findOneAndUpdate(
      { key: "global_site_content" },
      {
        content: mergedContent,
        updatedBy: auth.role,
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    await logSecurityEvent({
      eventType: "ADMIN_SETTINGS_UPDATED",
      severity: "MEDIUM",
      actor: { email: auth.email, role: auth.role },
      request,
      outcome: "SUCCESS",
      details: { updatedKeys: Object.keys(sanitized).slice(0, 20) },
    });

    return NextResponse.json({
      success: true,
      message: "Site content updated and saved to MongoDB successfully.",
      data: updated.content,
    });
  } catch (error) {
    console.error("POST /api/settings error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to persist settings in database.",
      },
      { status: 500 }
    );
  }
}
