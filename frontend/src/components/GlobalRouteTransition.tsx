"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import PageSpinner from "@/components/PageSpinner";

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
    <div className="fixed inset-0 z-[9990] bg-white/80 backdrop-blur-xs flex items-center justify-center animate-fade-in">
      <PageSpinner size="md" sub={loadingLabel} />
    </div>
  );
}
