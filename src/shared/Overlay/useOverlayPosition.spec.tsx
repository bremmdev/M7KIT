import { act, render, screen } from "@testing-library/react";
import { Popover, PopoverContent, PopoverTrigger } from "../../Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../Tooltip";

// jsdom has no layout, so the sizes are mocked: a trigger near the right edge, and content with a set width
let contentWidth: number;
let viewportWidth: number;

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

beforeEach(() => {
  contentWidth = 256;
  viewportWidth = 320;
  jest.spyOn(document.documentElement, "clientWidth", "get").mockImplementation(() => viewportWidth);
  jest.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(600);
  jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "BUTTON") return rect(220, 100, 40, 40);
    const maxWidth = Number.parseFloat(this.style.maxWidth);
    return rect(0, 0, Number.isNaN(maxWidth) ? contentWidth : Math.min(contentWidth, maxWidth), 100);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

function resizeTo(width: number) {
  viewportWidth = width;
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

describe.each([
  {
    name: "Tooltip",
    role: "tooltip",
    renderOpen: (style?: React.CSSProperties) =>
      render(
        <Tooltip open>
          <TooltipTrigger>Trigger</TooltipTrigger>
          <TooltipContent style={style}>Content</TooltipContent>
        </Tooltip>
      )
  },
  {
    name: "Popover",
    role: "dialog",
    renderOpen: (style?: React.CSSProperties) =>
      render(
        <Popover open>
          <PopoverTrigger>Trigger</PopoverTrigger>
          <PopoverContent style={style}>Content</PopoverContent>
        </Popover>
      )
  }
])("$name position", ({ role, renderOpen }) => {
  it("should shift the content inside the viewport when no alignment fits", () => {
    contentWidth = 280;
    renderOpen();

    // Centered on the trigger it would end at 380
    expect(screen.getByRole(role).style.translate).toBe("calc(-50% + -68px) 0");
    expect(screen.getByRole(role).style.maxWidth).toBe("");
  });

  it("should limit the width when the content is wider than the viewport", () => {
    contentWidth = 512;
    renderOpen();

    expect(screen.getByRole(role).style.maxWidth).toBe("304px");
  });

  it("should update when the viewport changes while open", () => {
    contentWidth = 512;
    renderOpen();

    resizeTo(1280);
    expect(screen.getByRole(role).style.maxWidth).toBe("");
    expect(screen.getByRole(role).style.translate).toBe("");

    resizeTo(320);
    expect(screen.getByRole(role).style.maxWidth).toBe("304px");
  });

  it("should keep the style prop", () => {
    contentWidth = 512;
    renderOpen({ color: "red", maxWidth: 200 });

    expect(screen.getByRole(role).style.color).toBe("red");
    expect(screen.getByRole(role).style.maxWidth).toBe("200px");
  });
});
