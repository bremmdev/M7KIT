import { determinePlacement, getArrowPositionStyle } from "./Tooltip.utils";

type Options = Parameters<typeof determinePlacement>[0];

// A 40px trigger in the middle of a 1000x800 viewport
const options = (overrides: Partial<Options> = {}): Options => ({
  content: { width: 200, height: 100 },
  anchor: { left: 480, right: 520, top: 380, bottom: 420 },
  gap: { top: 8, bottom: 8 },
  placement: "bottom center",
  viewport: { width: 1000, height: 800 },
  scrollTop: 0,
  ...overrides
});

describe("determinePlacement", () => {
  it.each([
    ["top left", 320],
    ["top center", 400],
    ["top right", 480],
    ["bottom left", 320],
    ["bottom center", 400],
    ["bottom right", 480]
  ] as const)("should keep %s when it fits", (placement, left) => {
    expect(determinePlacement(options({ placement }))).toEqual({ placement, left });
  });

  describe("Vertical", () => {
    it("should flip to the opposite side when only that side fits", () => {
      const nearBottom = { left: 480, right: 520, top: 740, bottom: 780 };
      const nearTop = { left: 480, right: 520, top: 20, bottom: 60 };

      expect(determinePlacement(options({ anchor: nearBottom })).placement).toBe("top center");
      expect(determinePlacement(options({ anchor: nearTop, placement: "top center" })).placement).toBe("bottom center");
    });

    it("should count the gap between the trigger and the content", () => {
      // 100px content + 8px padding fits above a trigger at 110, but not with the 8px gap
      const anchor = { left: 480, right: 520, top: 110, bottom: 150 };

      expect(determinePlacement(options({ anchor, placement: "top center" })).placement).toBe("bottom center");
    });

    it("should use the side with the most room when neither side fits", () => {
      const content = { width: 200, height: 300 };
      const viewport = { width: 1000, height: 256 };
      const low = { left: 480, right: 520, top: 180, bottom: 220 };
      const high = { left: 480, right: 520, top: 40, bottom: 80 };

      expect(determinePlacement(options({ content, viewport, anchor: low, scrollTop: 500 })).placement).toBe(
        "top center"
      );
      expect(
        determinePlacement(options({ content, viewport, anchor: high, scrollTop: 500, placement: "top center" }))
          .placement
      ).toBe("bottom center");
    });

    it("should not use the top when the content would start above the page", () => {
      const result = determinePlacement(
        options({
          content: { width: 200, height: 300 },
          viewport: { width: 1000, height: 256 },
          anchor: { left: 480, right: 520, top: 180, bottom: 220 },
          scrollTop: 0
        })
      );

      expect(result.placement).toBe("bottom center");
    });
  });

  describe("Horizontal", () => {
    it("should use the next position that fits", () => {
      const nearLeft = { left: 10, right: 50, top: 380, bottom: 420 };
      const nearRight = { left: 950, right: 990, top: 380, bottom: 420 };

      expect(determinePlacement(options({ anchor: nearLeft, placement: "bottom left" })).placement).toBe(
        "bottom right"
      );
      expect(determinePlacement(options({ anchor: nearRight, placement: "bottom right" })).placement).toBe(
        "bottom left"
      );
    });

    it("should shift the content inside the viewport when no position fits", () => {
      const content = { width: 280, height: 100 };
      const viewport = { width: 320, height: 800 };

      // Centered it would start at 100 and end at 380, 68px past the right padding
      expect(
        determinePlacement(options({ content, viewport, anchor: { left: 220, right: 260, top: 380, bottom: 420 } }))
      ).toEqual({ placement: "bottom center", left: 32, shift: -68 });

      // Centered it would start at -60
      expect(
        determinePlacement(options({ content, viewport, anchor: { left: 60, right: 100, top: 380, bottom: 420 } }))
      ).toEqual({ placement: "bottom center", left: 8, shift: 68 });
    });
  });
});

describe("getArrowPositionStyle", () => {
  it("should point at the center of the trigger and stay off the corners", () => {
    expect(getArrowPositionStyle("bottom center", 40)).toEqual({ left: "clamp(0.75rem, 40px, calc(100% - 0.75rem))" });
  });

  it("should have a position before the content is measured", () => {
    expect(getArrowPositionStyle("top left")).toEqual({ left: "calc(100% - 1.5rem)" });
    expect(getArrowPositionStyle("top center")).toEqual({ left: "50%" });
    expect(getArrowPositionStyle("top right")).toEqual({ left: "1.5rem" });
  });
});
