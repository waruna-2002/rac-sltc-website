"use client";

import React, { useState, useEffect } from "react";
import { getStoredSiteContent } from "@/lib/siteStore";

const DISMISSED_SESSION_KEY = "rac_sltc_festival_banner_dismissed_v1";

/**
 * Navbar Seamless Festival Ticker (Inline between Rotaract Logo and Join Us)
 * - Directly integrated into the header bar without any enclosing box, pill, or borders
 * - Emerges from the right (near Join Us) and softly fades away at the left (near the Rotaract logo)
 * - Dual-end gradient mask ensures smooth fade-in and fade-out
 * - Prominent, readable typography (15px-16px, font-semibold, clean white drop-shadow)
 * - Never wraps onto multiple lines (whitespace-nowrap)
 */
export default function FestivalBanner() {
  const [isVisible, setIsVisible] = useState(false);
  const [greetingText, setGreetingText] = useState("");

  useEffect(() => {
    const isDismissed =
      typeof window !== "undefined" &&
      sessionStorage.getItem(DISMISSED_SESSION_KEY) === "true";
    const current = getStoredSiteContent();

    const active = Boolean(
      current.festivalModeEnabled &&
        current.festivalBannerEnabled &&
        !isDismissed
    );
    setIsVisible(active);
    setGreetingText(
      current.festivalGreetingText ||
        "🎄 Season's Greetings from Rotaract Club of SLTC! Wishing you a Merry Christmas & a Joyous New Year! ✨"
    );

    // Listen for live admin updates
    const handleUpdate = (e) => {
      if (e.detail) {
        const stillDismissed =
          sessionStorage.getItem(DISMISSED_SESSION_KEY) === "true";
        const nowActive = Boolean(
          e.detail.festivalModeEnabled &&
            e.detail.festivalBannerEnabled &&
            !stillDismissed
        );
        setIsVisible(nowActive);
        if (e.detail.festivalGreetingText) {
          setGreetingText(e.detail.festivalGreetingText);
        }
      }
    };
    window.addEventListener("rotaract_site_content_updated", handleUpdate);

    // Sync from database
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          const stillDismissed =
            sessionStorage.getItem(DISMISSED_SESSION_KEY) === "true";
          const nowActive = Boolean(
            json.data.festivalModeEnabled &&
              json.data.festivalBannerEnabled &&
              !stillDismissed
          );
          setIsVisible(nowActive);
          if (json.data.festivalGreetingText) {
            setGreetingText(json.data.festivalGreetingText);
          }
        }
      })
      .catch((err) => console.log("Banner settings sync fallback:", err));

    return () => {
      window.removeEventListener("rotaract_site_content_updated", handleUpdate);
    };
  }, []);

  if (!isVisible) return null;

  return (
    <div
      className="flex-1 mx-2 sm:mx-4 md:mx-8 min-w-0 h-10 overflow-hidden flex items-center relative select-none"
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
          animation: "festival-ticker 24s linear infinite",
        }}
      >
        <span className="text-sm sm:text-[15px] md:text-base font-semibold text-white tracking-wide drop-shadow-[0_2px_10px_rgba(255,255,255,0.45)] px-10 flex items-center gap-2">
          {greetingText}
        </span>
        <span className="text-sm sm:text-[15px] md:text-base font-semibold text-white tracking-wide drop-shadow-[0_2px_10px_rgba(255,255,255,0.45)] px-10 flex items-center gap-2">
          {greetingText}
        </span>
      </div>
    </div>
  );
}
