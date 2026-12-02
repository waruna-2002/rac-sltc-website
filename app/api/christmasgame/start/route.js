import crypto from "node:crypto";
import dbConnect from "@/lib/mongodb";
import ChristmasPlayer from "@/models/ChristmasPlayer";
import ChristmasGameRun from "@/models/ChristmasGameRun";
import {
  corsOptionsResponse,
  jsonWithCors,
  verifyPlayerRequest,
} from "@/lib/christmasGameAuth";
import { checkServerRateLimit, getClientIp } from "@/lib/serverRateLimit";

const RUN_TTL_MS = 2 * 60 * 60 * 1000;

export async function OPTIONS(request) {
  return corsOptionsResponse(request);
}

export async function POST(request) {
  const auth = verifyPlayerRequest(request);
  if (!auth.valid) {
    return jsonWithCors({ success: false, error: auth.error }, 401, {}, request);
  }

  const ip = getClientIp(request);
  const ipRate = checkServerRateLimit(`christmasgame-start:ip:${ip}`, {
    limit: 40,
    windowMs: 5 * 60 * 1000,
  });
  if (!ipRate.allowed) {
    return jsonWithCors(
      {
        success: false,
        error: `Too many game starts. Please wait ${ipRate.resetInSeconds} seconds.`,
      },
      429,
      { "Retry-After": String(ipRate.resetInSeconds) },
      request
    );
  }

  const playerRate = checkServerRateLimit(`christmasgame-start:player:${auth.playerId}`, {
    limit: 20,
    windowMs: 5 * 60 * 1000,
  });
  if (!playerRate.allowed) {
    return jsonWithCors(
      {
        success: false,
        error: `Too many game starts. Please wait ${playerRate.resetInSeconds} seconds.`,
      },
      429,
      { "Retry-After": String(playerRate.resetInSeconds) },
      request
    );
  }

  try {
    await dbConnect();

    const playerExists = await ChristmasPlayer.exists({ _id: auth.playerId });
    if (!playerExists) {
      return jsonWithCors(
        { success: false, error: "Player account not found." },
        404,
        {},
        request
      );
    }

    const now = new Date();
    const run = await ChristmasGameRun.create({
      runId: crypto.randomUUID(),
      playerId: auth.playerId,
      nonce: crypto.randomBytes(32).toString("hex"),
      startedAt: now,
      expiresAt: new Date(now.getTime() + RUN_TTL_MS),
      used: false,
    });

    return jsonWithCors(
      {
        success: true,
        runId: run.runId,
        nonce: run.nonce,
        startedAt: run.startedAt.toISOString(),
      },
      201,
      { "Cache-Control": "no-store" },
      request
    );
  } catch (error) {
    console.error("POST /api/christmasgame/start error:", error);
    return jsonWithCors(
      { success: false, error: "Failed to initialize game run." },
      500,
      {},
      request
    );
  }
}
