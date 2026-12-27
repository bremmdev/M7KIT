import React from "react";
import { OverlayPlacement } from "../shared/Overlay/types";

export const OVERLAY_PADDING = 8; // px to keep free between the content and the edges of the viewport

export function getPlacementClasses(placement: OverlayPlacement) {
  return {
    "top left": "bottom-full right-0",
    "top center": "bottom-full left-1/2 -translate-x-1/2",
    "top right": "bottom-full left-0",
    "bottom left": "top-full right-0",
    "bottom center": "top-full left-1/2 -translate-x-1/2",
    "bottom right": "top-full left-0"
  }[placement];
}

// Returns classes for the invisible bridge that extends the hover area
export function getBridgeClasses(placement: OverlayPlacement) {
  const isTop = placement.startsWith("top");
  // Bridge extends from the content towards the trigger
  return isTop
    ? "before:absolute before:left-0 before:right-0 before:top-full before:h-3 before:bg-transparent"
    : "before:absolute before:left-0 before:right-0 before:bottom-full before:h-3 before:bg-transparent";
}

export function getArrowClasses(placement: OverlayPlacement) {
  // Arrow is a rotated square (w-3 h-3), half of it overlaps the edge of the content
  // Horizontal position is handled by getArrowPositionStyle
  return placement.startsWith("top") ? "bottom-0 -translate-x-1/2 -mb-1.5" : "top-0 -translate-x-1/2 -mt-1.5";
}

// arrowLeft is the center of the trigger, measured once the content is open
export function getArrowPositionStyle(placement: OverlayPlacement, arrowLeft?: number): React.CSSProperties {
  if (arrowLeft === undefined) {
    // Not measured yet, for example in server-rendered HTML
    if (placement.includes("center")) return { left: "50%" };
    return { left: placement.includes("left") ? "calc(100% - 1.5rem)" : "1.5rem" };
  }

  // Keep the arrow off the rounded corners
  return { left: `clamp(0.75rem, ${arrowLeft}px, calc(100% - 0.75rem))` };
}

type HorizontalPosition = "left" | "center" | "right";

type HorizontalEdges = Pick<DOMRect, "left" | "right">;

// Left edge of the content for a given horizontal position
function getContentLeft(contentWidth: number, anchor: HorizontalEdges, position: HorizontalPosition) {
  switch (position) {
    case "left":
      // Right-aligned with the trigger's right edge
      return anchor.right - contentWidth;
    case "center":
      return (anchor.left + anchor.right - contentWidth) / 2;
    case "right":
      // Left-aligned with the trigger's left edge
      return anchor.left;
  }
}

// Positions to try, starting with the requested one
const horizontalOrder: Record<HorizontalPosition, HorizontalPosition[]> = {
  left: ["left", "center", "right"],
  center: ["center", "left", "right"],
  right: ["right", "center", "left"]
};

type DeterminePlacementOptions = {
  /** Size of the content, already limited to the width of the viewport */
  content: { width: number; height: number };
  /** What the content is positioned against */
  anchor: HorizontalEdges & Pick<DOMRect, "top" | "bottom">;
  /** Space between the anchor and the content, above and below the anchor */
  gap: { top: number; bottom: number };
  placement: OverlayPlacement;
  viewport: { width: number; height: number };
  /** How far the page is scrolled */
  scrollTop: number;
};

/* STRATEGY:
1. Vertical: use the requested side if the content fits there, otherwise the opposite side if it fits there.
   If it fits on neither side, use the side with the most room. The user then scrolls to see the rest, so the top is only
   used when the content doesn't start above the page, where scrolling can't reach it
2. Horizontal: use the requested position if it fits, otherwise the next one that does (i.e. if left does not fit, try center, then right)
3. If no horizontal position fits, center on the trigger and shift the content just enough to stay inside the viewport
*/
export function determinePlacement({
  content,
  anchor,
  gap,
  placement,
  viewport,
  scrollTop
}: DeterminePlacementOptions): { placement: OverlayPlacement; left: number; shift?: number } {
  const [requestedVertical, requestedHorizontal] = placement.split(" ") as ["top" | "bottom", HorizontalPosition];

  const roomAbove = anchor.top - gap.top - OVERLAY_PADDING;
  const roomBelow = viewport.height - anchor.bottom - gap.bottom - OVERLAY_PADDING;
  const fits = { top: content.height <= roomAbove, bottom: content.height <= roomBelow };
  const opposite = requestedVertical === "top" ? "bottom" : "top";

  let vertical: "top" | "bottom";
  if (fits[requestedVertical]) {
    vertical = requestedVertical;
  } else if (fits[opposite]) {
    vertical = opposite;
  } else {
    const topIsReachable = anchor.top - gap.top - content.height + scrollTop >= 0;
    vertical = topIsReachable && roomAbove > roomBelow ? "top" : "bottom";
  }

  const maxLeft = viewport.width - OVERLAY_PADDING - content.width;

  for (const horizontal of horizontalOrder[requestedHorizontal]) {
    const left = getContentLeft(content.width, anchor, horizontal);
    if (left >= OVERLAY_PADDING && left <= maxLeft) {
      return { placement: `${vertical} ${horizontal}`, left };
    }
  }

  const centered = getContentLeft(content.width, anchor, "center");
  const left = Math.max(OVERLAY_PADDING, Math.min(centered, maxLeft));
  return { placement: `${vertical} center`, left, shift: left - centered };
}
