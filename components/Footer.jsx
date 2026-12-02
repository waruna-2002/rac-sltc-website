"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { 
  MapPin, 
  Mail, 
  ArrowRight,
  Heart
} from "lucide-react";
import { getStoredSiteContent } from "@/lib/siteStore";
import Image from "next/image";


// Self-contained Social Media SVG Icons
const Icons = {
  Facebook: () => (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
    </svg>
  ),
  Instagram: () => (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
    </svg>
  ),
  LinkedIn: () => (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
    </svg>
  ),
  YouTube: () => (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
    </svg>
  ),
};

export default function Footer() {
  const pathname = usePathname();
  const [email, setEmail] = useState("");
  const [site, setSite] = useState({
    address: "SLTC Research University, Ingiriya Road, Padukka, Sri Lanka",
    email: "rotaractclub@sltc.ac.lk",
    phone: "+94 77 123 4567",
    facebookUrl: "https://www.facebook.com/share/19mguwo9sP/",
    instagramUrl: "https://www.instagram.com/rotaract_sltc?mdxt=dzl0cHJwNGJzejE0",
    linkedinUrl: "",
    youtubeUrl: "",
  });

  useEffect(() => {
    setSite(getStoredSiteContent());

    const handleUpdate = (e) => {
      if (e.detail) {
        setSite((prev) => ({ ...prev, ...e.detail }));
      }
    };

    window.addEventListener("rotaract_site_content_updated", handleUpdate);

    // Fetch dynamic content from MongoDB settings API
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          setSite((prev) => ({ ...prev, ...json.data }));
        }
      })
      .catch((err) => console.log("Footer settings API fallback:", err));

    return () => window.removeEventListener("rotaract_site_content_updated", handleUpdate);
  }, []);

  if (
    pathname?.startsWith("/launch") ||
    pathname?.startsWith("/portal/") ||
    pathname?.startsWith("/christmasgame")
  ) {
    return null;
  }

  const handleSubscribe = (e) => {
    e.preventDefault();
    alert(`Subscribed with: ${email}`);
    setEmail("");
  };

  const navLinks = [
    { name: "HOME", href: "/" },
    { name: "ABOUT US", href: "/about-us" },
    { name: "OUR PEOPLE", href: "/our-people" },
    { name: "PROJECTS", href: "/projects" },
    { name: "MEDIA", href: "/media" },
    { name: "JOIN US", href: "/join-us" },
  ];

  // Helper to validate whether a custom social URL was actually provided by admin
  const isValidSocialUrl = (url, genericPattern = "") => {
    if (!url || typeof url !== "string") return false;
    const clean = url.trim().toLowerCase();
    if (!clean.startsWith("http")) return false;
    if (clean === "#" || clean === "https://#" || clean.endsWith(".com") || clean.endsWith(".com/")) {
      if (genericPattern && clean.includes(genericPattern)) return false;
    }
    return true;
  };

  // Only show social platforms with active links (LinkedIn only if explicitly added by admin; YouTube removed)
  const socialItems = [
    isValidSocialUrl(site.facebookUrl, "facebook.com") && {
      component: <Icons.Facebook />,
      href: site.facebookUrl,
      label: "Facebook",
    },
    isValidSocialUrl(site.instagramUrl, "instagram.com") && {
      component: <Icons.Instagram />,
      href: site.instagramUrl,
      label: "Instagram",
    },
    isValidSocialUrl(site.linkedinUrl, "linkedin.com") && {
      component: <Icons.LinkedIn />,
      href: site.linkedinUrl,
      label: "LinkedIn",
    },
  ].filter(Boolean);

  return (
    <footer className="relative bg-[#07070a] text-slate-300 pt-16 pb-8 overflow-hidden border-t border-slate-800/60 mt-16">
      {/* Background Pink Glow Effect */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-[#e6007e]/10 blur-[130px] rounded-full pointer-events-none -z-0" />

      <div className="max-w-7xl mx-auto px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8 pb-12 border-b border-slate-800/80">
          
          {/* Col 1 */}
          <div className="lg:col-span-4 flex flex-col justify-between">
            <div>
              <div className="mb-4">
                <Image
                  src="/images/rotaract-sltc-clean-logo.png"
                  alt="Rotaract Club of Sri Lanka Technology Campus"
                  width={240}
                  height={86}
                  className="h-12 sm:h-14 w-auto object-contain"
                />
                <p className="text-[11px] text-slate-400 tracking-widest uppercase mt-2">District 3220 • Sri Lanka &amp; Maldives</p>
              </div>

              <p className="text-slate-400 text-sm leading-relaxed mb-6 pr-4 font-light">
                Empowering youth through service and professional development at SLTC Research University. Join us in making an impact.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {socialItems.map((item, index) => (
                <motion.a
                  key={index}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={item.label}
                  whileHover={{ scale: 1.15, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  className="w-10 h-10 rounded-full bg-slate-900 border border-slate-700/60 flex items-center justify-center text-slate-400 hover:text-white hover:border-[#e6007e] hover:bg-[#e6007e]/10 transition-all duration-300"
                >
                  {item.component}
                </motion.a>
              ))}
            </div>
          </div>

          {/* Col 2 */}
          <div className="lg:col-span-2">
            <h4 className="text-white text-base font-semibold border-l-2 border-[#e6007e] pl-2.5 mb-5 tracking-wide">
              Explore
            </h4>
            <ul className="space-y-3">
              {navLinks.map((link, idx) => (
                <li key={idx}>
                  <Link 
                    href={link.href}
                    className="text-xs uppercase tracking-wider text-slate-400 hover:text-[#e6007e] transition-colors flex items-center gap-2 group"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-600 group-hover:bg-[#e6007e] transition-colors" />
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3 */}
          <div className="lg:col-span-3">
            <h4 className="text-white text-base font-semibold border-l-2 border-[#e6007e] pl-2.5 mb-5 tracking-wide">
              Contact Us
            </h4>
            <ul className="space-y-4 text-sm text-slate-400 font-light">
              <li className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#e6007e] shrink-0 mt-0.5" />
                <span>{site.address}</span>
              </li>
              <li className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-[#e6007e] shrink-0" />
                <a href={`mailto:${site.email}`} className="hover:text-white transition-colors">
                  {site.email}
                </a>
              </li>
            </ul>
          </div>

          {/* Col 4 */}
          <div className="lg:col-span-3">
            <h4 className="text-white text-base font-semibold border-l-2 border-[#e6007e] pl-2.5 mb-5 tracking-wide">
              Stay Updated
            </h4>
            <p className="text-slate-400 text-sm mb-4 font-light">
              Subscribe to our newsletter to get the latest updates and news.
            </p>
            <form onSubmit={handleSubscribe} className="flex flex-col gap-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Your email address"
                className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-800 focus:border-[#e6007e] focus:ring-1 focus:ring-[#e6007e] text-sm text-white placeholder-slate-500 outline-none transition-all"
              />
              <motion.button
                type="submit"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="w-full py-2.5 px-4 bg-[#e6007e] hover:bg-[#c4006c] text-white font-medium text-sm rounded-lg flex items-center justify-center gap-2 transition-colors shadow-lg shadow-[#e6007e]/20 cursor-pointer"
              >
                <span>Subscribe</span>
                <ArrowRight size={16} />
              </motion.button>
            </form>
          </div>

        </div>

        {/* Bottom */}
        <div className="pt-6 flex flex-col md:flex-row items-center justify-between text-xs text-slate-500 gap-4">
          <p>© 2026 Rotaract Club of SLTC. All rights reserved.</p>
          
          <div className="flex items-center gap-1.5 text-slate-400">
            <span>Made with</span>
            <Heart className="w-3.5 h-3.5 text-[#e6007e] fill-[#e6007e]" />
            <span>by IT Team of Rotaract SLTC</span>
          </div>

          <div className="flex items-center gap-6">
            <Link href="/privacy" className="hover:text-slate-300 transition-colors">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-slate-300 transition-colors">Terms of Service</Link>
          </div>
        </div>

      </div>
    </footer>
  );
}