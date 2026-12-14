"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Shared hook to give tab switches and form openings a consistent loading indicator
 * and brief transition delay (~250ms) so UI transitions feel deliberate rather than jarring.
 */
export function useDelayedAction(defaultDelayMs: number = 250) {
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const runWithDelay = useCallback(
    (label: string, action: () => void, delayMs: number = defaultDelayMs) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      setPendingLabel(label);
      timerRef.current = window.setTimeout(() => {
        action();
        setPendingLabel(null);
      }, delayMs);
    },
    [defaultDelayMs]
  );

  return { pendingLabel, runWithDelay };
}
