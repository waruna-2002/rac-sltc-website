import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbConnected = false;

  try {
    await dbConnect();
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  return NextResponse.json(
    {
      ok: true,
      status: dbConnected ? "healthy" : "degraded",
      db: dbConnected ? "connected" : "fallback",
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    {
      status: dbConnected ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
