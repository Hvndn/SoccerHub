"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSiteConfig } from "@/components/SiteConfigContext";

interface SeoRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

/**
 * Below-the-fold scroll reveal wrapper designed for SEO & Core Web Vitals:
 * - Renders visible ("visible") during SSR so crawlers and initial paint are never blocked.
 * - Uses GPU-composited transform/opacity only (zero CLS).
 * - Respects OS prefers-reduced-motion and Admin SiteConfig enableAnimations toggle.
 */
export default function SeoReveal({ children, className = "", delayMs = 0 }: SeoRevealProps) {
  const { config } = useSiteConfig();
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"visible" | "hidden">("visible");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!config.theme.enableAnimations || prefersReduced) {
      setState("visible");
      return;
    }

    const rect = el.getBoundingClientRect();
    // Only animate elements that start below the initial viewport fold
    if (rect.top <= window.innerHeight * 0.95) {
      setState("visible");
      return;
    }

    setState("hidden");

    if (typeof IntersectionObserver === "undefined") {
      setState("visible");
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setState("visible");
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "0px 0px -40px 0px", threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [config.theme.enableAnimations]);

  return (
    <div
      ref={ref}
      data-reveal={state}
      style={delayMs > 0 ? { transitionDelay: `${Math.min(delayMs, 240)}ms` } : undefined}
      className={`seo-reveal ${className}`.trim()}
    >
      {children}
    </div>
  );
}
