import dbConnect from "@/lib/mongodb";
import ChristmasPlayer from "@/models/ChristmasPlayer";
import {
  corsOptionsResponse,
  jsonWithCors,
  serializePlayer,
  verifyPlayerRequest,
} from "@/lib/christmasGameAuth";

export async function OPTIONS(request) {
  return corsOptionsResponse(request);
}

export async function GET(request) {
  const auth = verifyPlayerRequest(request);
  if (!auth.valid) {
    return jsonWithCors({ success: false, error: auth.error }, 401, {}, request);
  }

  try {
    await dbConnect();
    const player = await ChristmasPlayer.findById(auth.playerId)
      .select("-passwordHash")
      .lean();

    if (!player) {
      return jsonWithCors(
        { success: false, error: "Player account not found." },
        404,
        {},
        request
      );
    }

    return jsonWithCors(
      {
        success: true,
        player: serializePlayer(player),
      },
      200,
      { "Cache-Control": "no-store" },
      request
    );
  } catch (error) {
    console.error("GET /api/christmasgame/me error:", error);
    return jsonWithCors(
      { success: false, error: "Failed to verify player session." },
      500,
      {},
      request
    );
  }
}
