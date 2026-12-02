import mongoose from "mongoose";

const ChristmasGameRunSchema = new mongoose.Schema(
  {
    runId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    playerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChristmasPlayer",
      required: true,
      index: true,
    },
    nonce: {
      type: String,
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
    used: {
      type: Boolean,
      default: false,
    },
    submittedScore: {
      type: Number,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: "christmas_game_runs",
    timestamps: false,
  }
);

export default mongoose.models.ChristmasGameRun ||
  mongoose.model("ChristmasGameRun", ChristmasGameRunSchema, "christmas_game_runs");
