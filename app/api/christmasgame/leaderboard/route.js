import dbConnect from "@/lib/mongodb";
import ChristmasPlayer from "@/models/ChristmasPlayer";
import { corsOptionsResponse, jsonWithCors } from "@/lib/christmasGameAuth";

export async function OPTIONS(request) {
  return corsOptionsResponse(request);
}

export async function GET(request) {
  try {
    await dbConnect();

    const topPlayers = await ChristmasPlayer.find(
      { bestScore: { $gt: 0 } },
      { _id: 1, name: 1, bestScore: 1 }
    )
      .sort({ bestScore: -1, updatedAt: 1 })
      .limit(10)
      .lean();

    const leaderboard = topPlayers.map((entry, index) => ({
      rank: index + 1,
      id: String(entry._id),
      name: entry.name,
      bestScore: entry.bestScore ?? 0,
    }));

    return jsonWithCors(
      {
        success: true,
        leaderboard,
      },
      200,
      { "Cache-Control": "no-store" },
      request
    );
  } catch (error) {
    console.error("GET /api/christmasgame/leaderboard error:", error);
    return jsonWithCors(
      { success: false, error: "Failed to load leaderboard." },
      500,
      {},
      request
    );
  }
}
