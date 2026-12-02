"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { getStoredSiteContent } from "@/lib/siteStore";

/**
 * High-Aesthetic Realistic Falling Snowflake Effect for Festival/Christmas Mode
 * - Intricate 6-point crystal snowflakes, shimmering stars, and soft bokeh flakes
 * - Natural rotational spin, sinusoidal horizontal drift, and variable flutter
 * - 60fps GPU-optimized HTML5 canvas (zero DOM nodes)
 * - Scaled particle density for mobile battery conservation
 * - Completely non-intrusive (pointer-events: none)
 */
export default function SnowEffect() {
  const pathname = usePathname();
  const isExcludedRoute =
    pathname?.startsWith("/christmasgame") || pathname?.startsWith("/launch");
  const canvasRef = useRef(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    // Initial check from localStorage / default
    const current = getStoredSiteContent();
    setEnabled(Boolean(current.festivalModeEnabled && current.festivalSnowEnabled));

    // Listen for live admin updates
    const handleUpdate = (e) => {
      if (e.detail) {
        setEnabled(Boolean(e.detail.festivalModeEnabled && e.detail.festivalSnowEnabled));
      }
    };
    window.addEventListener("rotaract_site_content_updated", handleUpdate);

    // Sync with database settings
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          setEnabled(Boolean(json.data.festivalModeEnabled && json.data.festivalSnowEnabled));
        }
      })
      .catch((err) => console.log("Snow settings sync fallback:", err));

    return () => {
      window.removeEventListener("rotaract_site_content_updated", handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (!enabled || isExcludedRoute) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // Respect user's motion preferences
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    let animationFrameId;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const isMobile = width < 768;
    const particleCount = isMobile ? 22 : 46;

    // Create particles with realistic snowflake types
    const particles = Array.from({ length: particleCount }, () => {
      const typeRand = Math.random();
      const type = typeRand < 0.42 ? "crystal" : typeRand < 0.75 ? "star" : "fluff";
      const radius =
        type === "crystal"
          ? Math.random() * 3.5 + 4.5 // 4.5px - 8px crisp crystal
          : type === "star"
          ? Math.random() * 2.5 + 3.0 // 3px - 5.5px sparkling star
          : Math.random() * 2.0 + 2.0; // 2px - 4px soft fluff

      return {
        x: Math.random() * width,
        y: Math.random() * height,
        type,
        radius,
        speedY: type === "crystal" ? Math.random() * 0.8 + 0.6 : Math.random() * 1.1 + 0.5,
        speedX: (Math.random() - 0.5) * 0.35,
        sway: Math.random() * 0.8 + 0.4,
        swaySpeed: Math.random() * 0.015 + 0.008,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.016, // gentle spin
        alpha: Math.random() * 0.45 + 0.4, // 0.4 - 0.85 opacity
      };
    });

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    // Helper: Draw 6-point branched crystal snowflake
    const drawCrystal = (x, y, r, angle, alpha) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = `rgba(240, 248, 255, ${alpha})`;
      ctx.lineWidth = Math.max(1, r * 0.14);
      ctx.lineCap = "round";

      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, r);
        ctx.stroke();

        // Delicate V-branch on each arm
        if (r >= 4.5) {
          const bPos = r * 0.55;
          const bLen = r * 0.32;
          ctx.beginPath();
          ctx.moveTo(0, bPos);
          ctx.lineTo(-bLen, bPos - bLen * 0.5);
          ctx.moveTo(0, bPos);
          ctx.lineTo(bLen, bPos - bLen * 0.5);
          ctx.stroke();
        }
        ctx.rotate(Math.PI / 3);
      }
      ctx.restore();
    };

    // Helper: Draw 4-point shimmering star flake
    const drawStar = (x, y, r, angle, alpha) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 1;
      ctx.lineCap = "round";

      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.stroke();
        ctx.rotate(Math.PI / 4);
      }
      ctx.restore();
    };

    // Helper: Draw soft fluffy glowing flake
    const drawFluff = (x, y, r, alpha) => {
      ctx.save();
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(0.5, `rgba(235, 245, 255, ${alpha * 0.6})`);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += p.swaySpeed;
        p.angle += p.rotationSpeed;
        p.y += p.speedY;
        p.x += Math.sin(p.phase) * p.sway + p.speedX;

        // Wrap around bottom
        if (p.y > height + 12) {
          p.y = -12;
          p.x = Math.random() * width;
        }

        // Wrap around sides
        if (p.x > width + 12) {
          p.x = -12;
        } else if (p.x < -12) {
          p.x = width + 12;
        }

        if (p.type === "crystal") {
          drawCrystal(p.x, p.y, p.radius, p.angle, p.alpha);
        } else if (p.type === "star") {
          drawStar(p.x, p.y, p.radius, p.angle, p.alpha);
        } else {
          drawFluff(p.x, p.y, p.radius, p.alpha);
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [enabled, isExcludedRoute]);

  if (!enabled || isExcludedRoute) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-30 select-none touch-none"
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
      />
    </div>
  );
}
