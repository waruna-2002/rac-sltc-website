import mongoose from "mongoose";

const ChristmasPlayerSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    bestScore: {
      type: Number,
      default: 0,
      min: 0,
    },
    gamesPlayed: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    collection: "christmas_players",
    timestamps: true,
  }
);

ChristmasPlayerSchema.index({ bestScore: -1, updatedAt: 1 });

export default mongoose.models.ChristmasPlayer ||
  mongoose.model("ChristmasPlayer", ChristmasPlayerSchema, "christmas_players");
