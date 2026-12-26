"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

export const ROUTE_LOADING_EVENT = "turfzone:route-loading";

export function triggerRouteLoading(label = "Đang chuyển trang…") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ROUTE_LOADING_EVENT, { detail: { label } }));
}

export default function GlobalRouteTransition() {
  const pathname = usePathname();
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const minUntilRef = useRef<number>(0);

  const startLoading = (label = "Đang tải trang…") => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    minUntilRef.current = Date.now() + 260;
    setLoadingLabel(label);
    // Safety auto-hide if route didn't change (e.g. same-URL click or cancelled)
    hideTimerRef.current = window.setTimeout(() => {
      setLoadingLabel(null);
    }, 1500);
  };

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      startLoading(detail?.label || "Đang chuyển trang…");
    };

    const onAnchorClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      if (anchor.getAttribute("target") === "_blank") return;
      if (href === pathname) return;
      startLoading("Đang tải trang…");
    };

    window.addEventListener(ROUTE_LOADING_EVENT, onCustom);
    document.addEventListener("click", onAnchorClick, true);
    return () => {
      window.removeEventListener(ROUTE_LOADING_EVENT, onCustom);
      document.removeEventListener("click", onAnchorClick, true);
    };
  }, [pathname]);

  useEffect(() => {
    if (!loadingLabel) return;
    const remaining = Math.max(0, minUntilRef.current - Date.now());
    const t = window.setTimeout(() => {
      setLoadingLabel(null);
    }, remaining);
    return () => window.clearTimeout(t);
  }, [pathname]);

  if (!loadingLabel) return null;

  return (
    <>
      {/* transitions.dev silky top progress bar (no harsh white flash) */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-[3px] z-[9995] pointer-events-none bg-sky-100/70"
      >
        <div className="h-full w-full bg-[#0369a1] t-route-bar rounded-r-full shadow-[0_0_8px_rgba(3,105,161,0.45)]" />
      </div>

      {/* Subtle corner pill indicator instead of blocking the entire screen */}
      <div className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-[9990] pointer-events-none t-toast-in">
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/95 border border-slate-200 shadow-lg backdrop-blur-xs">
          <span className="w-4 h-4 rounded-full border-2 border-sky-200 border-t-[#0369a1] animate-spin shrink-0" />
          <span className="text-[13px] font-semibold text-slate-700 whitespace-nowrap">{loadingLabel}</span>
        </div>
      </div>
    </>
  );
}
