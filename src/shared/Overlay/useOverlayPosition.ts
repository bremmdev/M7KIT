import React from "react";
import { OverlayPlacement } from "./types";
import { determinePlacement, OVERLAY_PADDING } from "../../Tooltip/Tooltip.utils";

type OverlayPosition = {
  placement: OverlayPlacement;
  /** Horizontal shift in px from the centered position, when no alignment fits. Undefined when one does */
  shift?: number;
  /** Center of the trigger, in px from the left of the content's padding box */
  arrowLeft?: number;
  /** Width in px that fits in the viewport, when the content is wider than that */
  maxWidth?: number;
};

type UseOverlayPositionOptions = {
  open: boolean;
  placement: OverlayPlacement;
  triggerRef: React.RefObject<HTMLElement | null>;
  contentRef: React.RefObject<HTMLElement | null>;
  /** The style prop of the content. The styles for the position are added to it */
  style?: React.CSSProperties;
};

// clientWidth and clientHeight leave out the scrollbars, and stay the same when a mobile browser hides its address bar
function getViewport() {
  const { clientWidth, clientHeight } = document.documentElement;
  return { width: clientWidth || window.innerWidth, height: clientHeight || window.innerHeight };
}

const toCssLength = (value: string | number = "") => (typeof value === "number" ? `${value}px` : value);

function measure(
  content: HTMLElement,
  trigger: HTMLElement,
  placement: OverlayPlacement,
  style?: React.CSSProperties
): OverlayPosition {
  const viewport = getViewport();
  const availableWidth = viewport.width - 2 * OVERLAY_PADDING;

  // Measure without the limits of an earlier measurement, then with new ones: a narrower box is also taller
  const { maxWidth: previousMaxWidth, minWidth: previousMinWidth } = content.style;
  content.style.maxWidth = toCssLength(style?.maxWidth);
  content.style.minWidth = toCssLength(style?.minWidth);
  const isTooWide = content.getBoundingClientRect().width > availableWidth;
  if (isTooWide) {
    content.style.maxWidth = `${availableWidth}px`;
    content.style.minWidth = "0px";
  }
  const { width, height } = content.getBoundingClientRect();
  const { marginTop, marginBottom, borderLeftWidth } = getComputedStyle(content);
  content.style.maxWidth = previousMaxWidth;
  content.style.minWidth = previousMinWidth;

  const triggerRect = trigger.getBoundingClientRect();
  const { left, ...position } = determinePlacement({
    content: { width, height },
    // The placement classes position the content against its container, not against the trigger
    anchor: (content.offsetParent ?? trigger).getBoundingClientRect(),
    gap: { top: Number.parseFloat(marginBottom) || 0, bottom: Number.parseFloat(marginTop) || 0 },
    placement,
    viewport,
    scrollTop: window.scrollY
  });

  return {
    ...position,
    arrowLeft: triggerRect.left + triggerRect.width / 2 - left - (Number.parseFloat(borderLeftWidth) || 0),
    maxWidth: isTooWide ? availableWidth : undefined
  };
}

/**
 * Positions the content of a Tooltip or Popover inside the viewport, and keeps it there while it is open: browser zoom,
 * a larger font size and new content all change the space it needs or has.
 * It doesn't reposition on scroll, so content that is taller than the viewport can be scrolled into view.
 */
export function useOverlayPosition({ open, placement, triggerRef, contentRef, style }: UseOverlayPositionOptions) {
  const [position, setPosition] = React.useState<OverlayPosition>({ placement });

  // An inline style is a new object on every render, which shouldn't start the effect again
  const styleRef = React.useRef(style);
  React.useLayoutEffect(() => {
    styleRef.current = style;
  });

  React.useLayoutEffect(() => {
    if (!open) return;

    function update() {
      const content = contentRef.current;
      const trigger = triggerRef.current;
      if (!content || !trigger) return;

      const next = measure(content, trigger, placement, styleRef.current);
      setPosition((current) =>
        current.placement === next.placement &&
        current.shift === next.shift &&
        current.arrowLeft === next.arrowLeft &&
        current.maxWidth === next.maxWidth
          ? current
          : next
      );
    }

    // Mobile browsers also fire resize when the address bar hides on scroll, which leaves the layout as it was
    let viewport = getViewport();
    function handleResize() {
      const next = getViewport();
      if (next.width === viewport.width && next.height === viewport.height) return;
      viewport = next;
      update();
    }

    update();
    window.addEventListener("resize", handleResize);

    const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    if (contentRef.current) resizeObserver?.observe(contentRef.current);
    if (triggerRef.current) resizeObserver?.observe(triggerRef.current);

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
    };
  }, [open, placement, triggerRef, contentRef]);

  const contentStyle: React.CSSProperties = { ...style };
  if (position.shift !== undefined) {
    contentStyle.translate = `calc(-50% + ${position.shift}px) 0`;
  }
  if (position.maxWidth !== undefined) {
    contentStyle.maxWidth = position.maxWidth;
    contentStyle.minWidth = 0;
  }

  return { placement: position.placement, arrowLeft: position.arrowLeft, contentStyle };
}
