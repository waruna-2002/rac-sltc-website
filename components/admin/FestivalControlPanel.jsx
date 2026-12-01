"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { 
  Sparkles, 
  Snowflake, 
  Check, 
  BellRing, 
  ShieldCheck, 
  Eye, 
  RotateCcw,
  Sliders,
  Calendar
} from "lucide-react";
import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";

const PRESET_MESSAGES = [
  {
    label: "Christmas & New Year (Recommended)",
    text: "🎄 Season's Greetings from Rotaract Club of SLTC! Wishing you a Merry Christmas & a Joyous New Year! ✨",
  },
  {
    label: "Merry Christmas Focus",
    text: "🎅 Merry Christmas to all Rotaractors & Friends from RAC SLTC! May your season be filled with peace and joy! ❄️",
  },
  {
    label: "New Year Celebration",
    text: "✨ Wishing you a Prosperous & Impactful New Year from the Rotaract Club of SLTC! 🎆",
  },
];

export default function FestivalControlPanel({
  siteContent,
  setSiteContent,
  onSave,
  showToast,
}) {
  const [isSaving, setIsSaving] = useState(false);

  // Local state helper for siteContent
  const updateSetting = (field, value) => {
    setSiteContent((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    try {
      if (onSave) {
        await onSave(e);
      }
      showToast("Festival Mode settings updated and broadcast successfully!", "success");
    } catch (err) {
      console.error("Save festival error:", err);
      showToast("Failed to save festival settings.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const isFestivalActive = Boolean(siteContent?.festivalModeEnabled);
  const isSnowActive = Boolean(siteContent?.festivalSnowEnabled);
  const isBannerActive = Boolean(siteContent?.festivalBannerEnabled);
  const greetingText =
    siteContent?.festivalGreetingText ||
    "🎄 Season's Greetings from Rotaract Club of SLTC! Wishing you a Merry Christmas & a Joyous New Year! ✨";

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Top Header Card */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-[#0c1017] via-[#0d161a] to-[#0c1017] border border-slate-800 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Sparkles className="w-5 h-5 text-emerald-400" />
            </span>
            <h2 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
              Festival & Seasonal Theme Studio
            </h2>
          </div>
          <p className="text-xs text-slate-400 max-w-xl pl-11">
            Toggle Christmas & Holiday effects dynamically across the entire website without touching code or Rotary brand assets.
          </p>
        </div>

        {/* Master Status Badge */}
        <div className="flex items-center gap-3 self-start sm:self-center pl-11 sm:pl-0">
          <span
            className={`px-3 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase border flex items-center gap-1.5 ${
              isFestivalActive
                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 shadow-sm shadow-emerald-500/20"
                : "bg-slate-800/80 text-slate-400 border-slate-700"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isFestivalActive ? "bg-emerald-400 animate-ping" : "bg-slate-500"
              }`}
            />
            {isFestivalActive ? "Festival Mode Active" : "Festival Mode Off"}
          </span>
        </div>
      </div>

      {/* Main Settings Card */}
      <div className="p-6 rounded-3xl bg-[#0c1017] border border-slate-800 space-y-6 shadow-xl">
        {/* Setting 1: Master Switch */}
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <span>🎄 Enable Festival Mode (Christmas / Holiday Season)</span>
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed max-w-lg">
              Main switch for all seasonal animations and greeting banners. When turned off in January, the website instantly returns to its standard appearance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateSetting("festivalModeEnabled", !isFestivalActive)}
            className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              isFestivalActive ? "bg-emerald-600" : "bg-slate-700"
            }`}
            role="switch"
            aria-checked={isFestivalActive}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                isFestivalActive ? "translate-x-7" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Feature Switches Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Falling Snow Toggle */}
          <div
            className={`p-4 rounded-2xl border transition-all ${
              !isFestivalActive
                ? "opacity-50 pointer-events-none bg-slate-900/30 border-slate-800"
                : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  <Snowflake className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Falling Snow Effect</h4>
                  <p className="text-[11px] text-slate-400">Smooth 60fps canvas particles</p>
                </div>
              </div>
              <button
                type="button"
                disabled={!isFestivalActive}
                onClick={() => updateSetting("festivalSnowEnabled", !isSnowActive)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  isSnowActive && isFestivalActive ? "bg-cyan-600" : "bg-slate-700"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    isSnowActive && isFestivalActive ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Top Announcement Banner Toggle */}
          <div
            className={`p-4 rounded-2xl border transition-all ${
              !isFestivalActive
                ? "opacity-50 pointer-events-none bg-slate-900/30 border-slate-800"
                : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <BellRing className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Top Greeting Banner</h4>
                  <p className="text-[11px] text-slate-400">Dismissible holiday ribbon on Navbar</p>
                </div>
              </div>
              <button
                type="button"
                disabled={!isFestivalActive}
                onClick={() => updateSetting("festivalBannerEnabled", !isBannerActive)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  isBannerActive && isFestivalActive ? "bg-amber-600" : "bg-slate-700"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    isBannerActive && isFestivalActive ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Setting 2: Custom Greeting Message */}
        <div
          className={`space-y-3 pt-2 ${
            !isFestivalActive || !isBannerActive ? "opacity-50 pointer-events-none" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Greeting Banner Text:
            </label>
            <span className="text-[11px] text-slate-400 font-mono">
              {greetingText.length} characters
            </span>
          </div>

          <Input
            value={greetingText}
            onChange={(e) => updateSetting("festivalGreetingText", e.target.value)}
            placeholder="Type holiday greeting message..."
            className="w-full text-sm font-medium"
          />

          {/* Quick Presets */}
          <div className="space-y-1.5 pt-1">
            <span className="text-[11px] font-semibold text-slate-400">Quick Presets:</span>
            <div className="flex flex-wrap gap-2">
              {PRESET_MESSAGES.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => updateSetting("festivalGreetingText", preset.text)}
                  className="px-2.5 py-1 rounded-lg text-[11px] bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Preview Card */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <Eye className="w-3.5 h-3.5" />
            <span>Real-Time Navbar Ticker Preview</span>
          </div>
          <div
            className="overflow-hidden h-12 bg-black/60 rounded-2xl flex items-center relative select-none border border-slate-800"
            style={{
              maskImage:
                "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)",
            }}
          >
            <div
              className="flex items-center whitespace-nowrap will-change-transform"
              style={{
                animation: "festival-ticker 20s linear infinite",
              }}
            >
              <span className="text-sm font-semibold text-white px-8 flex items-center gap-2 drop-shadow-sm">
                {greetingText}
              </span>
              <span className="text-sm font-semibold text-white px-8 flex items-center gap-2 drop-shadow-sm">
                {greetingText}
              </span>
            </div>
          </div>
        </div>

        {/* Rotary Brand Safety Guarantee Card */}
        <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/20 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-emerald-200/90">
            <h5 className="font-bold text-emerald-300">Rotary & Rotaract Brand Compliance</h5>
            <p className="leading-relaxed text-[11px] text-emerald-200/80">
              The official Rotaract Club of SLTC logo, crest geometry, typography, and core brand color palette remain 100% untouched and protected in full accordance with Rotary International District 3220 Visual Identity Guidelines.
            </p>
          </div>
        </div>

        {/* Actions Button */}
        <div className="pt-2 flex justify-end">
          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-6 py-2.5 rounded-xl shadow-lg shadow-emerald-600/30 cursor-pointer flex items-center gap-2 text-xs"
          >
            {isSaving ? (
              <span>Saving to Cloud Database...</span>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Save & Broadcast Festival Mode</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
