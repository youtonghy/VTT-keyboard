"use client";

import { type RefObject, useLayoutEffect, useState } from "react";

export type AnchoredPosition = {
  left: number;
  width: number;
  /** Below the trigger: distance from the top. Above: from the bottom. */
  top?: number;
  bottom?: number;
  side: "top" | "bottom";
  maxHeight: number;
};

const EDGE = 8;

/**
 * Places a fixed menu under its trigger, or above it when there is more room
 * there, at least as wide as the trigger and kept inside the viewport. It
 * follows the trigger on scroll and resize while open.
 */
export function useAnchoredPosition(
  anchorRef: RefObject<HTMLElement | null>,
  open: boolean,
  {
    gap = 6,
    minWidth = 208,
    maxHeight = 320,
    align = "start" as "start" | "end",
  } = {},
) {
  const [position, setPosition] = useState<AnchoredPosition | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(
        Math.max(rect.width, minWidth),
        window.innerWidth - EDGE * 2,
      );
      const start = align === "end" ? rect.right - width : rect.left;
      const left = Math.min(
        Math.max(start, EDGE),
        window.innerWidth - EDGE - width,
      );
      const below = window.innerHeight - rect.bottom - gap - EDGE;
      const above = rect.top - gap - EDGE;
      const side =
        below < Math.min(maxHeight, 240) && above > below ? "top" : "bottom";
      setPosition({
        left,
        width,
        side,
        maxHeight: Math.min(maxHeight, side === "bottom" ? below : above),
        ...(side === "bottom"
          ? { top: rect.bottom + gap }
          : { bottom: window.innerHeight - rect.top + gap }),
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchorRef, open, gap, minWidth, maxHeight, align]);

  return position;
}
