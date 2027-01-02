import React from "react";
import { flushSync } from "react-dom";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { announce, cancelAnnouncement } from "./Announcer";
import { useAnnounce } from "./useAnnounce";
import { Politeness } from "./Announcer.types";
import { Button } from "../Button";
import { Drawer, DrawerContent, DrawerRoot, DrawerTrigger } from "../Drawer";
import { useDrawer } from "../Drawer/Drawer.utils";
import { SortableList } from "../SortableList";
import { Switch } from "../Switch";
import { cn } from "../utils/cn";
import { AnnouncerInspector } from "../_stories/AnnouncerInspector";

/**
 * `announce()` and `useAnnounce()` tell screen reader users about something that changed without moving focus: the
 * result of an action ("Profile saved"), a waiting state, progress, or an error. This is what WCAG 2.2 SC 4.1.3 Status
 * Messages asks for. Multiple components can use the same component. `Switch`, `ThemeToggle` and `SortableList` use it too,
 * so the whole page shares one pair of live regions and one queue.
 *
 * ## Usage
 *
 * ```tsx
 * import { announce, cancelAnnouncement, useAnnounce } from "@bremmdev/m7kit";
 *
 * // Anywhere, also outside React
 * announce("Profile saved");
 * announce("Connection lost. Your changes are not saved.", { politeness: "assertive" });
 *
 * // In a component: creates the live regions on mount, inside the component's dialog if it has one
 * const listRef = React.useRef<HTMLUListElement>(null);
 * const announceFromList = useAnnounce(listRef);
 * announceFromList(`Moved ${label} to position ${index + 1} of ${total}`, { id: listId });
 *
 * // A waiting message that is no longer true: the user stopped the upload
 * announce("Uploading", { id: "upload", delay: 1000 });
 * cancelAnnouncement("upload");
 * ```
 *
 * | Option | Default | |
 * | --- | --- | --- |
 * | `politeness` | `"polite"` | `"assertive"` only for errors and time-critical messages: WCAG counts other use as a failure |
 * | `from` | | The element the message comes from. Inside an open dialog, the message goes to that dialog's regions |
 * | `id` | | A waiting message with the same `id` is replaced, so a burst only announces the latest. When written, an older message with the same `id` is removed |
 * | `delay` | | Milliseconds to wait before the message is written. A newer message with the same `id` starts the wait again, so a quick series is announced once, when it stops |
 * | `timeout` | `7000` | Milliseconds before the message is removed from its region |
 *
 * `cancelAnnouncement(id)` drops the waiting message with that `id`, for when nothing needs to be said anymore, such as a
 * delayed "Uploading" after the upload was stopped. A message that is already written stays.
 * `clearAnnouncer(politeness?)` cancels all waiting messages and empties the regions.
 *
 * ## How it works
 *
 * - **Two live regions**, one polite and one assertive (`role="log"`, `aria-relevant="additions"`), visually hidden.
 * - **One element per message.** A message is added as a new child instead of replacing the region's text, so messages
 *   from different components can't overwrite each other, and a repeated message is announced again.
 * - **One message at a time**, about 100 ms after `announce()`, then 250 ms apart. Assertive messages go first.
 * - **A new pair waits 150 ms** before its first message: screen readers can miss a message in a region that was only
 *   just added. `useAnnounce()`, `Drawer` and a `Popover` with `trapFocus` create their regions ahead of time.
 * - **Dialogs.** Everything outside a modal dialog is hidden from screen readers, live regions included. So a message
 *   goes to the regions inside the open modal: the one around `from`, or else the topmost one, even when it comes from
 *   the page behind it. Without an open modal it goes to the regions at the end of `<body>`. Topmost is the dialog
 *   that was opened last, wherever it is in the document, also inside a web component's open shadow root. Closed modals
 *   that stay on the page don't count, as long as they are hidden with more than `opacity: 0`.
 * - **Removed after 7 seconds**, so old messages aren't found later when browsing the page.
 *
 * ## When not to use it
 *
 * - The message is **visible** ("3 results" above a list): make that element the live region (`role="status"`), so
 *   everyone gets the same text.
 * - The **state of a control** changed (expanded, selected, checked): use `aria-expanded`, `aria-selected`, … on the
 *   control. Screen readers announce those already, an announcement as well is heard twice.
 * - The user has to **act** on it (a dialog, a message with buttons): move focus to it.
 * - It is an **error**: keep visible error text next to the field. An announcement disappears.
 *
 * ## The stories
 *
 * Each story has a **live region inspector**: a visual copy of the hidden regions, showing where they are, whether
 * screen readers can hear them, what is in them now, and a timeline of every message. All stories on this page share
 * one announcer, so every inspector shows every message: open a single story to see one scenario at a time.
 *
 * Test with real screen readers too: NVDA + Firefox or Chrome, JAWS + Chrome, Narrator + Edge, VoiceOver + Safari
 * (macOS and iOS), TalkBack + Chrome. Results differ between screen readers, and between versions.
 */
const meta: Meta = {
  title: "Utilities/Announcer",
  tags: ["autodocs"]
};
export default meta;

type Story = StoryObj;

const Scenario = ({ children, inspector }: { children: React.ReactNode; inspector?: React.ReactNode }) => (
  <div className="p-8 grid gap-8 lg:grid-cols-2 items-start text-foreground">
    <div className="flex flex-col gap-4 items-start">{children}</div>
    {inspector ?? <AnnouncerInspector />}
  </div>
);

const settingsDrawerClasses = "p-6 flex flex-col gap-6 text-foreground";

/**
 * Polite messages wait until the screen reader has finished what it is saying. Assertive messages may interrupt it.
 * Watch each message appear in its own region, and disappear again after 7 seconds.
 */
export const PoliteAndAssertive: Story = {
  render: () => (
    <Scenario>
      <Button onClick={() => announce("Profile saved")}>Announce "Profile saved" (polite)</Button>
      <Button
        variant="secondary"
        onClick={() => announce("Connection lost. Your changes are not saved.", { politeness: "assertive" })}
      >
        Announce "Connection lost" (assertive)
      </Button>
    </Scenario>
  )
};

/**
 * Setting the same text again is not a change, so a live region whose text is replaced stays silent. Here every
 * message is a new element, so the repeat is announced again.
 *
 * - **Twice at once**: two separate "Saved" elements, 250 ms apart. Without an id the old message is NOT replaced
 * - **With an id**, click a few times: each click is a new element, so it is announced again, and it replaces the
 *   previous one, so the region doesn't fill up with copies. This is what a read-only `Switch` does.
 */
export const SameMessageTwice: Story = {
  render: () => (
    <Scenario>
      <Button
        onClick={() => {
          announce("Saved");
          announce("Saved");
        }}
      >
        Announce "Saved" twice at once
      </Button>
      <Button variant="secondary" onClick={() => announce("Read only", { id: "same-message-demo" })}>
        Announce "Read only" with an id (click a few times)
      </Button>
    </Scenario>
  )
};

/**
 * A burst is written one message at a time, 250 ms apart, so screen readers get each one separately.
 *
 * - **Without an id**: all five messages, in order, 250 ms apart in the timeline.
 * - **With one id**: messages from the same source replace each other while they wait, so only "Volume 50%" is
 *   written.
 * - **Moves 200 ms apart, with one id**: like an item moved with quick key presses. Each message has been written
 *   before the next one comes, so the moves are written one by one, and a screen reader reads them out one after
 *   another.
 * - **Moves 200 ms apart, with one id and a delay**: each move starts the 500 ms wait again, so only "Moved Apple to
 *   position 5 of 5" is written, 500 ms after the last move. `SortableList` does this.
 */
// Moves from position 1 to 5, 200 ms apart, like quick key presses
const announceMoves = (delay?: number) => {
  for (const [step, position] of [2, 3, 4, 5].entries()) {
    setTimeout(() => announce(`Moved Apple to position ${position} of 5`, { id: "move-demo", delay }), step * 200);
  }
};

export const BurstOfMessages: Story = {
  render: () => (
    <Scenario>
      <Button
        onClick={() => {
          for (let message = 1; message <= 5; message++) {
            announce(`Message ${message} of 5`);
          }
        }}
      >
        Announce 5 messages without an id
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          for (const volume of [10, 20, 30, 40, 50]) {
            announce(`Volume ${volume}%`, { id: "volume-demo" });
          }
        }}
      >
        Announce 5 messages with one id
      </Button>
      <Button variant="secondary" onClick={() => announceMoves()}>
        Announce 4 moves, 200 ms apart, with one id
      </Button>
      <Button variant="secondary" onClick={() => announceMoves(500)}>
        Announce 4 moves, 200 ms apart, with one id and a delay
      </Button>
    </Scenario>
  )
};

/**
 * One click announces "Draft saved" (polite) and then "Connection lost" (assertive). The assertive message is written
 * first and the polite one 250 ms later, each in its own region.
 *
 * What happens next is up to the screen reader. VoiceOver interrupts what it is reading for the assertive message, and
 * may drop the polite one. NVDA, JAWS and Narrator treat both as polite and read them in turn.
 */
export const PoliteAndAssertiveAtTheSameMoment: Story = {
  render: () => (
    <Scenario>
      <Button
        onClick={() => {
          announce("Draft saved");
          announce("Connection lost. Your changes are not saved.", { politeness: "assertive" });
        }}
      >
        Announce a polite and an assertive message at once
      </Button>
    </Scenario>
  )
};

const AnnounceFromInside = () => {
  const ref = React.useRef<HTMLButtonElement>(null);
  const announceFromButton = useAnnounce(ref);

  return (
    <Button ref={ref} onClick={() => announceFromButton("Settings saved")}>
      Save settings
    </Button>
  );
};

/**
 * The Drawer is a modal dialog: everything behind it is inert and hidden from screen readers, live regions included.
 * So a message from inside the Drawer goes to a pair of regions inside it, created when it opens. The inspector marks
 * the pair on the page as silent while the Drawer is open.
 */
export const FromInsideAnOpenDrawer: Story = {
  render: () => (
    <Scenario>
      <DrawerRoot>
        <DrawerTrigger className="px-4 py-2 rounded-md bg-foreground text-foreground-inverse font-medium focus-ring">
          Open settings
        </DrawerTrigger>
        <Drawer aria-label="Settings">
          <DrawerContent className={settingsDrawerClasses}>
            <h2 className="text-2xl font-bold">Settings</h2>
            <AnnounceFromInside />
            <AnnouncerInspector title="Inspector (inside the Drawer)" />
          </DrawerContent>
        </Drawer>
      </DrawerRoot>
    </Scenario>
  )
};

// Creates the regions of its dialog on mount, and announces from there
const FromInside = ({ message, children }: { message: string; children: React.ReactNode }) => {
  const ref = React.useRef<HTMLButtonElement>(null);
  const announceFromButton = useAnnounce(ref);

  return (
    <Button ref={ref} onClick={() => announceFromButton(message)}>
      {children}
    </Button>
  );
};

const OpenAndAnnounceLater = () => {
  const { open } = useDrawer();
  const ref = React.useRef<HTMLButtonElement>(null);
  // Creates the page's regions on mount, so the inspector shows them going silent while the Drawer is open
  const announceFromPage = useAnnounce(ref);

  return (
    <Button
      ref={ref}
      onClick={() => {
        open();
        // A message from the page, for example a background upload that finishes
        setTimeout(() => announceFromPage("Upload finished"), 2000);
      }}
    >
      Open the Drawer, the page announces in 2 seconds
    </Button>
  );
};

/**
 * A message from the page while the Drawer is open, like a background upload that finishes. It comes from a button on
 * the page, and the page is inert while the Drawer is open: the inspector marks the page's regions as silent. So the
 * announcer sends it to the topmost open modal instead: watch "Upload finished" arrive in the Drawer's regions after
 * 2 seconds.
 */
export const FromOutsideWhileTheDrawerIsOpen: Story = {
  render: () => (
    <Scenario>
      <DrawerRoot>
        <OpenAndAnnounceLater />
        <Drawer aria-label="Upload">
          <DrawerContent className={settingsDrawerClasses}>
            <h2 className="text-2xl font-bold">Upload</h2>
            <p>In 2 seconds the page announces "Upload finished". It arrives in the regions inside this Drawer.</p>
            <AnnouncerInspector title="Inspector (inside the Drawer)" />
          </DrawerContent>
        </Drawer>
      </DrawerRoot>
    </Scenario>
  )
};

const SaveAndClose = () => {
  const { close } = useDrawer();
  const ref = React.useRef<HTMLButtonElement>(null);
  const announceFromButton = useAnnounce(ref);

  return (
    <Button
      ref={ref}
      onClick={() => {
        announceFromButton("Settings saved");
        close();
      }}
    >
      Save and close
    </Button>
  );
};

/**
 * "Save and close" announces "Settings saved" from inside the Drawer and closes it in the same click. The announcer
 * picks the regions when it writes the message, about 100 ms later, not when `announce()` is called. By then the
 * Drawer is closed and hidden, so the message goes to the regions on the page.
 */
export const WhileTheDrawerCloses: Story = {
  render: () => (
    <Scenario>
      <DrawerRoot>
        <DrawerTrigger className="px-4 py-2 rounded-md bg-foreground text-foreground-inverse font-medium focus-ring">
          Open settings
        </DrawerTrigger>
        <Drawer aria-label="Settings">
          <DrawerContent className={settingsDrawerClasses}>
            <h2 className="text-2xl font-bold">Settings</h2>
            <SaveAndClose />
          </DrawerContent>
        </Drawer>
      </DrawerRoot>
    </Scenario>
  )
};

const Dialog = ({
  label,
  children,
  ref
}: {
  label: string;
  children: React.ReactNode;
  ref: React.Ref<HTMLDialogElement>;
}) => (
  <dialog
    ref={ref}
    aria-label={label}
    className="m-auto p-6 w-[36rem] rounded-md border border-neutral bg-surface text-foreground backdrop:bg-black/50"
  >
    <div className="flex flex-col gap-4 items-start">
      <h2 className="text-2xl font-bold">{label}</h2>
      {children}
    </div>
  </dialog>
);

const StackedDialogs = () => {
  const editRef = React.useRef<HTMLDialogElement>(null);
  const confirmRef = React.useRef<HTMLDialogElement>(null);

  return (
    <>
      <Button onClick={() => editRef.current?.showModal()}>Edit the photo</Button>
      {/* Opens on top of the dialog below, but comes before it in the document */}
      <Dialog ref={confirmRef} label="Discard changes?">
        <div className="flex flex-wrap gap-4">
          <FromInside message="Changes discarded">Discard</FromInside>
          <Button variant="secondary" onClick={() => confirmRef.current?.close()}>
            Keep editing
          </Button>
        </div>
        <AnnouncerInspector className="w-full" title="Inspector (Discard changes?)" />
      </Dialog>
      <Dialog ref={editRef} label="Edit photo">
        <div className="flex flex-wrap gap-4">
          <FromInside message="Photo rotated">Rotate</FromInside>
          <Button variant="secondary" onClick={() => confirmRef.current?.showModal()}>
            Discard changes…
          </Button>
          <Button variant="secondary" onClick={() => editRef.current?.close()}>
            Close
          </Button>
        </div>
        <AnnouncerInspector className="w-full" title="Inspector (Edit photo)" />
      </Dialog>
    </>
  );
};

/**
 * A confirmation opens on top of another dialog, and comes **before** it in the document. Only the dialog that was
 * opened last can be heard, so its place in the document says nothing. The announcer looks at where focus is, or else
 * at what is in the middle of the window: everything outside the top dialog is inert and can be neither.
 *
 * - Open **Edit the photo**, then **Discard changes…**, then click **Discard**: "Changes discarded" arrives in the
 *   regions inside "Discard changes?", the dialog on top.
 * - Click **Keep editing** and **Rotate**: "Photo rotated" arrives in the regions inside "Edit photo".
 */
export const InTheTopmostOfTwoDialogs: Story = {
  render: () => (
    <Scenario>
      <StackedDialogs />
    </Scenario>
  )
};

const panelClasses = "p-4 rounded-md border border-neutral bg-surface";

const DialogOverAriaModal = () => {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const [panelOpen, setPanelOpen] = React.useState(false);

  return (
    <>
      <Button onClick={() => setPanelOpen(true)}>Open the filters</Button>
      <Dialog ref={dialogRef} label="Session expires soon">
        <div className="flex flex-wrap gap-4">
          <FromInside message="Session extended">Stay signed in</FromInside>
          <Button variant="secondary" onClick={() => dialogRef.current?.close()}>
            Close
          </Button>
        </div>
        <AnnouncerInspector className="w-full" title="Inspector (Session expires soon)" />
      </Dialog>
      {panelOpen && (
        <div role="dialog" aria-modal="true" aria-label="Filters" className={cn(panelClasses, "flex flex-wrap gap-4")}>
          <FromInside message="Filters applied">Apply filters</FromInside>
          <Button variant="secondary" onClick={() => dialogRef.current?.showModal()}>
            Let the session expire
          </Button>
          <Button variant="secondary" onClick={() => setPanelOpen(false)}>
            Close the filters
          </Button>
        </div>
      )}
    </>
  );
};

/**
 * A `<dialog>` opens over a panel with `aria-modal="true"`. The panel still says it is modal and comes last in the
 * document, but it is inert now.
 *
 * - Click **Open the filters** and **Apply filters**: "Filters applied" arrives inside "Filters".
 * - Click **Let the session expire** and **Stay signed in**: "Session extended" arrives inside the `<dialog>`.
 */
export const InADialogOverAnAriaModalPanel: Story = {
  render: () => (
    <Scenario>
      <DialogOverAriaModal />
    </Scenario>
  )
};

// The ways a closed panel is hidden while it stays on the page
const closedPanels = {
  "visibility: hidden": { style: { visibility: "hidden" } },
  "aria-hidden": { "aria-hidden": true, style: { opacity: 0 } },
  inert: { inert: true, style: { opacity: 0 } }
} satisfies Record<string, React.ComponentProps<"div">>;

const ClosedPanel = () => {
  const [hiddenWith, setHiddenWith] = React.useState<keyof typeof closedPanels>("visibility: hidden");

  return (
    <>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="font-medium mb-1">The closed panel is hidden with</legend>
        {(Object.keys(closedPanels) as Array<keyof typeof closedPanels>).map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name="closed-panel"
              checked={hiddenWith === value}
              onChange={() => setHiddenWith(value)}
            />
            {value}
          </label>
        ))}
      </fieldset>
      <Button onClick={() => announce("Saved")}>Save</Button>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Closed panel"
        className={panelClasses}
        {...closedPanels[hiddenWith]}
      >
        This panel is closed
      </div>
    </>
  );
};

/**
 * Some modals stay on the page when they close, with `aria-modal="true"` still on them, for example to animate. A
 * message in there is never heard, so it has to go to the page.
 *
 * Click **Save** for each way to hide the panel: "Saved" arrives on the page every time.
 *
 * With only `opacity: 0` a panel still counts as open, for the announcer and for screen readers. Hide it in one of
 * these ways too.
 */
export const WithAClosedModalOnThePage: Story = {
  render: () => (
    <Scenario>
      <ClosedPanel />
    </Scenario>
  )
};

const WebComponentDialog = () => {
  const hostRef = React.useRef<HTMLDivElement>(null);
  const getDialog = () => hostRef.current?.shadowRoot?.querySelector("dialog");

  // A custom element would do this in its constructor. A plain element keeps the story small
  React.useLayoutEffect(() => {
    const host = hostRef.current;
    if (host && !host.shadowRoot) {
      host.attachShadow({
        mode: "open"
      }).innerHTML = `<style>dialog { box-sizing: border-box; width: min(36rem, 100%); padding: 1.5rem; background: var(--color-surface); color: var(--color-foreground); }</style>
         <dialog aria-label="Web component"><slot></slot></dialog>`;
    }
  }, []);

  return (
    <>
      <Button onClick={() => getDialog()?.showModal()}>Open the web component</Button>
      <div ref={hostRef}>
        <div className="flex flex-col gap-4 items-start text-foreground">
          <div className="flex flex-wrap gap-4">
            <FromInside message="Saved in the web component">Save</FromInside>
            <Button variant="secondary" onClick={() => announce("Upload finished")}>
              Announce without an element
            </Button>
            <Button variant="secondary" onClick={() => getDialog()?.close()}>
              Close
            </Button>
          </div>
          <AnnouncerInspector className="w-full" title="Inspector (inside the web component)" />
        </div>
      </div>
    </>
  );
};

/**
 * The `<dialog>` is inside the shadow root of a web component, where `document.querySelector()` and `closest()` don't
 * look. Both buttons announce inside that dialog: one passes its own element, the other passes nothing.
 *
 * This doesn't work for a closed shadow root when no element inside it is given.
 */
export const InAWebComponent: Story = {
  render: () => (
    <Scenario>
      <WebComponentDialog />
    </Scenario>
  )
};

const fruits = ["Apple", "Banana", "Cherry", "Date", "Elderberry"];

const DeleteWithFocusMove = () => {
  const [items, setItems] = React.useState(fruits);
  const [politeness, setPoliteness] = React.useState<Politeness>("polite");
  const listRef = React.useRef<HTMLUListElement>(null);
  const announceFromList = useAnnounce(listRef);

  const remove = (index: number) => {
    const removed = items[index];
    flushSync(() => setItems((current) => current.filter((_, i) => i !== index)));

    // Focus goes to the next item's button (or the previous one at the end), then the message is announced
    const buttons = listRef.current?.querySelectorAll("button");
    buttons?.[Math.min(index, buttons.length - 1)]?.focus();
    announceFromList(`${removed} deleted`, { politeness });
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex gap-4">
        <legend className="font-medium mb-1">Politeness of the message</legend>
        {(["polite", "assertive"] as const).map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name="delete-politeness"
              checked={politeness === value}
              onChange={() => setPoliteness(value)}
            />
            {value}
          </label>
        ))}
      </fieldset>
      <ul ref={listRef} aria-label="Fruits" className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li key={item} className="flex items-center justify-between gap-4 w-72">
            {item}
            <Button variant="secondary" aria-label={`Delete ${item}`} onClick={() => remove(index)}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
      <Button onClick={() => setItems(fruits)}>Reset the list</Button>
    </div>
  );
};

/**
 * Deleting an item moves focus to the next item's Delete button and announces "<item> deleted". The screen reader
 * reads the newly focused button and the message, so the two can collide.
 *
 * The timeline shows the order: first the focus change, then the message about 100 ms later. A polite message is read
 * after the focused button. Compare it with assertive in VoiceOver, which can cut off the button's name.
 */
export const RightAfterFocusMoves: Story = {
  render: () => (
    <Scenario inspector={<AnnouncerInspector logFocus />}>
      <DeleteWithFocusMove />
    </Scenario>
  )
};

/**
 * `cancelAnnouncement(id)` drops the waiting message with that `id`. Messages with another `id` stay queued.
 *
 * - Click **Queue two messages**: both wait 3 seconds (`delay`). Then click **Cancel "Report ready"** within those 3
 *   seconds: only "Draft saved" reaches the timeline.
 * - Cancel **after** the 3 seconds: nothing changes. A message that is already written stays until its timeout,
 *   because the screen reader already has it and removing it is silent.
 */
export const CancelAWaitingMessage: Story = {
  render: () => (
    <Scenario>
      <Button
        onClick={() => {
          announce("Report ready", { id: "report-demo", delay: 3000 });
          announce("Draft saved", { id: "draft-demo", delay: 3000 });
        }}
      >
        Queue two messages, written in 3 seconds
      </Button>
      <Button variant="secondary" onClick={() => cancelAnnouncement("report-demo")}>
        Cancel "Report ready"
      </Button>
    </Scenario>
  )
};

/**
 * The library's own components announce through the same regions.
 *
 * - **Read-only Switch**: click it or press Space. The click does nothing, so the switch announces "Read only". Click
 *   quickly: the attempts are merged into one message.
 * - **SortableList**: enter edit mode and move items with the arrow keys. Each move is announced politely. Move an
 *   item several times quickly: only the final position is announced, half a second after the last move.
 */
export const InLibraryComponents: Story = {
  render: () => (
    <Scenario>
      <div className="flex items-center gap-3">
        <Switch id="announcer-read-only-switch" readOnly defaultChecked />
        <label htmlFor="announcer-read-only-switch">Notifications (read-only)</label>
      </div>
      <SortableList title="Favorite fruits" titleElement="h3" items={["Apple", "Banana", "Cherry", "Date"]} />
    </Scenario>
  )
};
