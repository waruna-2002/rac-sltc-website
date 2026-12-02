import dbConnect from "@/lib/mongodb";
import ChristmasPlayer from "@/models/ChristmasPlayer";
import ChristmasGameRun from "@/models/ChristmasGameRun";
import {
  corsOptionsResponse,
  jsonWithCors,
  serializePlayer,
  verifyPlayerRequest,
  verifyRunSignature,
} from "@/lib/christmasGameAuth";
import { checkServerRateLimit, getClientIp } from "@/lib/serverRateLimit";
import { logSecurityEvent, maskEmail } from "@/lib/socLogger";

const MAX_PLAUSIBLE_SCORE = 250_000;
const STARTING_GIFTS = 20;

function parseNonNegInt(val) {
  if (typeof val === "number") {
    return Number.isInteger(val) && val >= 0 ? val : null;
  }
  return null;
}

export async function OPTIONS(request) {
  return corsOptionsResponse(request);
}

export async function POST(request) {
  const auth = verifyPlayerRequest(request);
  if (!auth.valid) {
    return jsonWithCors({ success: false, error: auth.error }, 401, {}, request);
  }

  const ip = getClientIp(request);
  const ipRate = checkServerRateLimit(`christmasgame-score:ip:${ip}`, {
    limit: 40,
    windowMs: 10 * 60 * 1000,
  });
  if (!ipRate.allowed) {
    await logSecurityEvent({
      eventType: "GAME_SCORE_LOCKOUT",
      severity: "MEDIUM",
      actor: { email: maskEmail(auth.email), role: "player" },
      request,
      outcome: "DENIED",
      details: { scope: "ip", playerId: auth.playerId },
    });
    return jsonWithCors(
      {
        success: false,
        error: `Too many score submissions. Please wait ${ipRate.resetInSeconds} seconds.`,
      },
      429,
      { "Retry-After": String(ipRate.resetInSeconds) },
      request
    );
  }

  const cooldownRate = checkServerRateLimit(
    `christmasgame-score:cooldown:${auth.playerId}`,
    {
      limit: 1,
      windowMs: 8 * 1000,
    }
  );
  if (!cooldownRate.allowed) {
    return jsonWithCors(
      {
        success: false,
        error: `Please wait ${cooldownRate.resetInSeconds} seconds before submitting another score.`,
      },
      429,
      { "Retry-After": String(cooldownRate.resetInSeconds) },
      request
    );
  }

  const playerRate = checkServerRateLimit(
    `christmasgame-score:player:${auth.playerId}`,
    {
      limit: 20,
      windowMs: 10 * 60 * 1000,
    }
  );
  if (!playerRate.allowed) {
    await logSecurityEvent({
      eventType: "GAME_SCORE_LOCKOUT",
      severity: "MEDIUM",
      actor: { email: maskEmail(auth.email), role: "player" },
      request,
      outcome: "DENIED",
      details: { scope: "player", playerId: auth.playerId },
    });
    return jsonWithCors(
      {
        success: false,
        error: `Score submission limit reached. Please wait ${playerRate.resetInSeconds} seconds.`,
      },
      429,
      { "Retry-After": String(playerRate.resetInSeconds) },
      request
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonWithCors(
      { success: false, error: "Invalid JSON payload." },
      400,
      {},
      request
    );
  }

  const runId = typeof body?.runId === "string" ? body.runId.trim() : "";
  const sig = typeof body?.sig === "string" ? body.sig.trim() : "";
  const rawScore = body?.score;
  const numericScore =
    typeof rawScore === "number"
      ? rawScore
      : typeof rawScore === "string" && rawScore.trim() !== ""
      ? Number(rawScore)
      : NaN;

  if (!runId || runId.length > 100 || !sig) {
    return jsonWithCors(
      { success: false, error: "Missing or invalid game run verification." },
      400,
      {},
      request
    );
  }

  if (
    !Number.isFinite(numericScore) ||
    numericScore < 0 ||
    numericScore > MAX_PLAUSIBLE_SCORE
  ) {
    await logSecurityEvent({
      eventType: "GAME_ANTICHEAT_REJECTED",
      severity: "HIGH",
      actor: { email: maskEmail(auth.email), role: "player" },
      request,
      outcome: "DENIED",
      details: { reason: "implausible_score", score: rawScore, runId },
    });
    return jsonWithCors(
      { success: false, error: "Score must be within valid limits." },
      400,
      {},
      request
    );
  }

  const cleanScore = Math.floor(numericScore);
  const stats = body?.stats;
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) {
    return jsonWithCors(
      { success: false, error: "Missing match statistics." },
      400,
      {},
      request
    );
  }

  const regularChimneys = parseNonNegInt(stats.regularChimneys);
  const goldenChimneys = parseNonNegInt(stats.goldenChimneys);
  const regularRoofs = parseNonNegInt(stats.regularRoofs);
  const goldenRoofs = parseNonNegInt(stats.goldenRoofs);
  const giftsMissed = parseNonNegInt(stats.giftsMissed);

  if (
    regularChimneys === null ||
    goldenChimneys === null ||
    regularRoofs === null ||
    goldenRoofs === null ||
    giftsMissed === null
  ) {
    return jsonWithCors(
      { success: false, error: "Invalid match statistics." },
      400,
      {},
      request
    );
  }

  const expectedScore =
    regularChimneys * 100 +
    goldenChimneys * 200 +
    regularRoofs * 50 +
    goldenRoofs * 75;

  if (cleanScore !== expectedScore) {
    await logSecurityEvent({
      eventType: "GAME_ANTICHEAT_REJECTED",
      severity: "HIGH",
      actor: { email: maskEmail(auth.email), role: "player" },
      request,
      outcome: "DENIED",
      details: { reason: "score_mismatch", cleanScore, expectedScore, runId },
    });
    return jsonWithCors(
      { success: false, error: "Score verification failed (score mismatch)." },
      400,
      {},
      request
    );
  }

  const giftsLost = regularRoofs + goldenRoofs + giftsMissed;
  if (giftsLost !== STARTING_GIFTS + goldenChimneys) {
    await logSecurityEvent({
      eventType: "GAME_ANTICHEAT_REJECTED",
      severity: "HIGH",
      actor: { email: maskEmail(auth.email), role: "player" },
      request,
      outcome: "DENIED",
      details: {
        reason: "gift_conservation_mismatch",
        giftsLost,
        expected: STARTING_GIFTS + goldenChimneys,
        runId,
      },
    });
    return jsonWithCors(
      {
        success: false,
        error: "Score verification failed (gift count mismatch).",
      },
      400,
      {},
      request
    );
  }

  const totalHits =
    regularChimneys + goldenChimneys + regularRoofs + goldenRoofs;
  const totalDrops = totalHits + giftsMissed;

  try {
    await dbConnect();

    const run = await ChristmasGameRun.findOne({
      runId,
      playerId: auth.playerId,
    }).lean();

    if (!run) {
      await logSecurityEvent({
        eventType: "GAME_ANTICHEAT_REJECTED",
        severity: "HIGH",
        actor: { email: maskEmail(auth.email), role: "player" },
        request,
        outcome: "DENIED",
        details: { reason: "unknown_run_id", runId },
      });
      return jsonWithCors(
        { success: false, error: "Invalid or expired game session." },
        403,
        {},
        request
      );
    }

    if (run.used) {
      await logSecurityEvent({
        eventType: "GAME_ANTICHEAT_REJECTED",
        severity: "MEDIUM",
        actor: { email: maskEmail(auth.email), role: "player" },
        request,
        outcome: "DENIED",
        details: { reason: "replay_attempt", runId },
      });
      return jsonWithCors(
        { success: false, error: "This game run has already been submitted." },
        409,
        {},
        request
      );
    }

    if (run.expiresAt && new Date(run.expiresAt).getTime() <= Date.now()) {
      return jsonWithCors(
        { success: false, error: "Game session expired." },
        403,
        {},
        request
      );
    }

    const sigValid = verifyRunSignature({
      runId,
      nonce: run.nonce,
      score: cleanScore,
      regularChimneys,
      goldenChimneys,
      regularRoofs,
      goldenRoofs,
      giftsMissed,
      sig,
    });

    if (!sigValid) {
      await logSecurityEvent({
        eventType: "GAME_ANTICHEAT_REJECTED",
        severity: "HIGH",
        actor: { email: maskEmail(auth.email), role: "player" },
        request,
        outcome: "DENIED",
        details: { reason: "signature_mismatch", cleanScore, runId },
      });
      return jsonWithCors(
        { success: false, error: "Run integrity signature mismatch." },
        403,
        {},
        request
      );
    }

    const elapsedSec = Math.max(
      0,
      (Date.now() - new Date(run.startedAt).getTime()) / 1000
    );

    const minDropDurationSec = Math.max(2.0, (totalDrops - 1) * 0.65 + 0.7);
    const maxPossibleHitsInTime = Math.floor((elapsedSec + 2.5) / 1.1);

    if (elapsedSec < minDropDurationSec || totalHits > maxPossibleHitsInTime) {
      await logSecurityEvent({
        eventType: "GAME_ANTICHEAT_REJECTED",
        severity: "HIGH",
        actor: { email: maskEmail(auth.email), role: "player" },
        request,
        outcome: "DENIED",
        details: {
          reason: "timing_violation",
          elapsedSec: Number(elapsedSec.toFixed(2)),
          minDropDurationSec: Number(minDropDurationSec.toFixed(2)),
          totalHits,
          maxPossibleHitsInTime,
          runId,
        },
      });
      return jsonWithCors(
        {
          success: false,
          error: "Score rejected by server timing verification.",
        },
        400,
        {},
        request
      );
    }

    const lockedRun = await ChristmasGameRun.findOneAndUpdate(
      { _id: run._id, used: false },
      {
        $set: {
          used: true,
          submittedScore: cleanScore,
          completedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!lockedRun) {
      return jsonWithCors(
        { success: false, error: "This game run has already been submitted." },
        409,
        {},
        request
      );
    }

    const existing = await ChristmasPlayer.findById(auth.playerId)
      .select("bestScore")
      .lean();

    if (!existing) {
      return jsonWithCors(
        { success: false, error: "Player account not found." },
        404,
        {},
        request
      );
    }

    const isNewBest = cleanScore > (existing.bestScore ?? 0);

    const updatedPlayer = await ChristmasPlayer.findByIdAndUpdate(
      auth.playerId,
      {
        $inc: { gamesPlayed: 1 },
        $max: { bestScore: cleanScore },
      },
      {
        returnDocument: "after",
        select: "-passwordHash",
      }
    ).lean();

    return jsonWithCors(
      {
        success: true,
        score: cleanScore,
        isNewBest,
        isNewHighScore: isNewBest,
        player: serializePlayer(updatedPlayer),
      },
      200,
      {},
      request
    );
  } catch (error) {
    console.error("POST /api/christmasgame/score error:", error);
    return jsonWithCors(
      { success: false, error: "Failed to save score. Please try again." },
      500,
      {},
      request
    );
  }
}
