import * as React from "react";
import { OverlayPlacement } from "../shared/Overlay/types";

export type TooltipTriggerProps = React.ComponentProps<"button">;

export type TooltipContentProps = React.ComponentProps<"div"> & {
  /**
   * Preferred placement of the tooltip. When the tooltip doesn't fit there, it moves to the opposite side, to another
   * alignment, or as far as needed to stay inside the viewport.
   * @default "bottom center"
   */
  placement?: OverlayPlacement;
};

export type TooltipProps = React.ComponentProps<"div"> & {
  /**
   * Fade in on hover
   * @default true
   */
  fade?: boolean;
  /** Time user needs to hover for the tooltip to appear
   * @default 500
   */
  hoverDelay?: number;
  /**
   * Whether the tooltip is currently open in controlled mode
   * @default undefined
   */
  open?: boolean;
  /**
   * Event handler called when the tooltip is opened or closed.
   * Use this in controlled mode to update the parent component's state.
   */
  onOpenChange?: (open: boolean) => void;
  /**
   * The behavior of the tooltip on mobile devices
   * @default "off"
   */
  touchBehavior?: "tap" | "off"; //off means no touch behavior
};
