/**
 * Finds the modal dialog on top of the page. Everything outside it is hidden from screen readers, so that's where the
 * announcer has to put its messages.
 *
 * jsdom has no top layer, no layout and no inertness, so the unit tests only cover part of this.
 * `npm run test:announcer` checks it in real browsers.
 */

export const MODAL_SELECTOR = "[aria-modal='true']";

// The parent as the browser renders it: out of a shadow root to its host, and from slotted content to its slot.
// closest() and contains() stop at those borders, and a web component's dialog is often on the other side
const getParent = (node: Node): Node | null =>
  (node instanceof Element && node.assignedSlot) || node.parentNode || (node instanceof ShadowRoot ? node.host : null);

export const findAround = (element: Element | null | undefined, matches: (element: Element) => boolean) => {
  for (let node: Node | null = element ?? null; node; node = getParent(node)) {
    if (node instanceof Element && matches(node)) {
      return node;
    }
  }
  return null;
};

const isInside = (element: Element, container: Element) => findAround(element, (el) => el === container) !== null;

// A dialog opened with showModal(). :modal tells it from show(). Without support (jsdom), an open dialog counts as
// modal: a region inside an open dialog can always be heard, so that's the safe side
const isNativeModal = (element: Element) => {
  if (!(element instanceof HTMLDialogElement) || !element.open) {
    return false;
  }
  try {
    return element.matches(":modal");
  } catch {
    return true;
  }
};

// A dialog opened with showModal() isn't inert when an element around it is, such as a <body> that is made inert while
// the dialog is open. So only look up to that dialog
const isInert = (element: Element) =>
  findAround(element, (el) => el.hasAttribute("inert") || isNativeModal(el))?.hasAttribute("inert") ?? false;

// Closed modals often stay on the page with their aria-modal, hidden in one of these ways
const isHidden = (element: Element) =>
  isInert(element) ||
  findAround(element, (el) => el.matches("[hidden], [aria-hidden='true'], dialog:not([open])")) !== null ||
  (typeof element.checkVisibility === "function" && !element.checkVisibility({ visibilityProperty: true }));

// Another modal: a visible element that matches MODAL_SELECTOR
const isOtherModal = (element: Element) =>
  element.matches(MODAL_SELECTOR) && !isNativeModal(element) && !isHidden(element);

const getFocused = () => {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  return element;
};

const getElementAt = (x: number, y: number) => {
  // jsdom has no layout, so no elementFromPoint() either
  let element = document.elementFromPoint?.(x, y) ?? null;
  for (let root = element?.shadowRoot; root; root = element?.shadowRoot) {
    const inner = root.elementFromPoint(x, y);
    if (!inner || inner === element || inner.getRootNode() !== root) {
      break;
    }
    element = inner;
  }
  return element;
};

// The modal dialog on top. The browser doesn't say which one that is, and their order in the document isn't the order
// they were opened in. But everything outside the top one is inert, and inert content can't have focus or be hit by a
// pointer. So the dialog around the focused element is the top one, and so is the one around the element in the middle
// of the window (its backdrop counts as the dialog) or in the middle of the dialog itself. Both also find a dialog in
// a shadow root, which querySelectorAll() doesn't. The last one in the document is only a guess for when neither works
const getTopmostNativeModal = () => {
  const reachable =
    findAround(getFocused(), isNativeModal) ??
    findAround(getElementAt(window.innerWidth / 2, window.innerHeight / 2), isNativeModal);
  if (reachable) {
    return reachable;
  }

  const open = Array.from(document.querySelectorAll("dialog[open]")).filter(isNativeModal);
  const hit = open.filter((dialog) => {
    const { left, top, width, height } = dialog.getBoundingClientRect();
    return findAround(getElementAt(left + width / 2, top + height / 2), isNativeModal) === dialog;
  });
  return hit.at(-1) ?? open.at(-1) ?? null;
};

// The modal the user is in. A native one makes other modals inert too, unless they are inside it. Of several other
// modals, the one with focus, or else the last one in the document
export const getTopmostModal = () => {
  const native = getTopmostNativeModal();
  const isReachable = (element: Element) => isOtherModal(element) && (!native || isInside(element, native));

  return (
    findAround(getFocused(), isReachable) ??
    Array.from(document.querySelectorAll(MODAL_SELECTOR)).filter(isReachable).at(-1) ??
    native
  );
};

// The open dialog around the element, modal or not
const getOwnDialog = (element: Element) => {
  const dialog = findAround(element, (el) => el instanceof HTMLDialogElement || el.matches(MODAL_SELECTOR));
  if (dialog instanceof HTMLDialogElement) {
    return dialog.open ? dialog : null;
  }
  return dialog && isOtherModal(dialog) ? dialog : null;
};

// Where a message can be heard right now
export const getContainer = (from?: Element | null): Element => {
  const topmost = getTopmostModal();
  const own = from?.isConnected ? getOwnDialog(from) : null;

  // The element's own dialog, unless another modal is open on top of it: that one makes the rest of the page inert
  if (own && (!topmost || isInside(own, topmost))) {
    return own;
  }

  return topmost ?? document.body;
};
