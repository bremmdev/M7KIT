/**
 * Checks in real browsers where the announcer puts its messages when there are modals on the page, with the
 * "Utilities/Announcer" stories. jsdom can't: it has no top layer, no layout, no inertness and no accessibility tree.
 *
 *   npm run test:announcer                                   builds Storybook, then runs the checks
 *   npm run test:announcer -- --url http://localhost:6006    uses a running Storybook instead (faster)
 *
 * In Chromium it also asks the accessibility tree whether screen readers can get to the message. Firefox and WebKit are
 * skipped when they aren't installed: `npx playwright install chromium firefox webkit`.
 * Exits with 1 when a check fails.
 */
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const storybookDir = path.join(root, "node_modules/.cache/announcer-storybook");
const urlArgIndex = process.argv.indexOf("--url");
const externalUrl = urlArgIndex === -1 ? undefined : process.argv[urlArgIndex + 1];

// [story, steps, where the message should be: the aria-label of its dialog, or "page"]. A step is the name of a button
// or radio to click, or a function
const loseFocus = (page) =>
  page.evaluate(() => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    element?.blur();
  });
// A message from nowhere in particular: the "Upload finished" of the page, after focus was lost
const scenarios = [
  ["from-inside-an-open-drawer", ["Open settings", "Save settings"], "Settings saved", "Settings"],
  [
    "from-outside-while-the-drawer-is-open",
    ["Open the Drawer, the page announces in 2 seconds"],
    "Upload finished",
    "Upload"
  ],
  ["while-the-drawer-closes", ["Open settings", "Save and close"], "Settings saved", "page"],
  ["in-the-topmost-of-two-dialogs", ["Edit the photo", "Rotate"], "Photo rotated", "Edit photo"],
  [
    "in-the-topmost-of-two-dialogs",
    ["Edit the photo", "Discard changes…", "Discard"],
    "Changes discarded",
    "Discard changes?"
  ],
  [
    "in-the-topmost-of-two-dialogs",
    ["Edit the photo", "Discard changes…", "Discard", loseFocus],
    "Changes discarded",
    "Discard changes?"
  ],
  [
    "in-the-topmost-of-two-dialogs",
    ["Edit the photo", "Discard changes…", "Keep editing", "Rotate"],
    "Photo rotated",
    "Edit photo"
  ],
  ["in-a-dialog-over-an-aria-modal-panel", ["Open the filters", "Apply filters"], "Filters applied", "Filters"],
  [
    "in-a-dialog-over-an-aria-modal-panel",
    ["Open the filters", "Let the session expire", "Stay signed in"],
    "Session extended",
    "Session expires soon"
  ],
  ["with-a-closed-modal-on-the-page", ["visibility: hidden", "Save"], "Saved", "page"],
  ["with-a-closed-modal-on-the-page", ["aria-hidden", "Save"], "Saved", "page"],
  ["with-a-closed-modal-on-the-page", ["inert", "Save"], "Saved", "page"],
  ["in-a-web-component", ["Open the web component", "Save"], "Saved in the web component", "Web component"],
  ["in-a-web-component", ["Open the web component", "Announce without an element"], "Upload finished", "Web component"],
  [
    "in-a-web-component",
    ["Open the web component", "Announce without an element", loseFocus],
    "Upload finished",
    "Web component"
  ]
];

const mimeTypes = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml"
};

function buildStorybook() {
  console.log("Building Storybook…");
  const result = spawnSync("npx", ["storybook", "build", "--test", "--quiet", "--output-dir", storybookDir], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32"
  });
  if (result.status !== 0) {
    throw new Error("Storybook build failed");
  }
}

/** Serves the static Storybook build on a free port */
function serveStorybook() {
  const server = createServer((request, response) => {
    const filePath = path.join(storybookDir, decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    if (!filePath.startsWith(storybookDir) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] ?? "application/octet-stream" });
    createReadStream(filePath).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// Runs in the page: the element that holds the message, also in a shadow root
function findMessage(message) {
  const search = (searchRoot) => {
    for (const element of searchRoot.querySelectorAll("*")) {
      if (element.matches("[data-m7kit-announcer] > [aria-live] > *") && element.textContent === message) {
        return element;
      }
      const inner = element.shadowRoot && search(element.shadowRoot);
      if (inner) return inner;
    }
    return null;
  };
  return search(document);
}

async function runScenario(context, baseUrl, [story, steps, message], isChromium) {
  const page = await context.newPage();
  try {
    await page.goto(`${baseUrl}/iframe.html?id=utilities-announcer--${story}&viewMode=story`);
    for (const step of steps) {
      if (typeof step === "function") {
        await step(page);
        continue;
      }
      const control = page
        .getByRole("button", { name: step, exact: true })
        .or(page.getByRole("radio", { name: step, exact: true }));
      await control.click();
    }
    const element = await page.waitForFunction(findMessage, message, { timeout: 5000 });
    const location = await element.evaluate((node) => {
      const container = node.parentElement.parentElement.parentElement;
      return container ? (container === document.body ? "page" : container.getAttribute("aria-label")) : "nowhere";
    });
    if (!isChromium) return location;

    // The region in the accessibility tree: it is ignored when it is inert or hidden
    await page.evaluate(
      ([find, text]) => {
        window.announcedIn = new Function(`return ${find}`)()(text).parentElement;
      },
      [findMessage.toString(), message]
    );
    const client = await context.newCDPSession(page);
    const { result } = await client.send("Runtime.evaluate", { expression: "window.announcedIn" });
    const { nodes } = await client.send("Accessibility.getPartialAXTree", {
      objectId: result.objectId,
      fetchRelatives: false
    });
    const reasons = (nodes[0].ignoredReasons ?? []).map((reason) => reason.name).join(", ");
    return nodes[0].ignored ? `${location}, hidden from screen readers (${reasons})` : location;
  } catch (error) {
    return `error: ${error.message.split("\n")[0]}`;
  } finally {
    await page.close();
  }
}

async function runChecks(engine, baseUrl) {
  if (!existsSync(engine.executablePath())) {
    return { line: `${engine.name()}: not installed, skipped`, failed: 0 };
  }
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const failures = [];
    // Five pages at a time
    const waiting = [...scenarios];
    const worker = async () => {
      for (let scenario = waiting.shift(); scenario; scenario = waiting.shift()) {
        const actual = await runScenario(context, baseUrl, scenario, engine === chromium);
        const [story, steps, message, expected] = scenario;
        if (actual !== expected) {
          const names = steps.map((step) => (typeof step === "function" ? "(lose focus)" : step)).join(" → ");
          failures.push(
            `  FAIL ${story}: ${names}\n       "${message}" should be in: ${expected}. It was in: ${actual}`
          );
        }
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    const passed = scenarios.length - failures.length;
    return {
      line: [`${engine.name()} ${browser.version()}: ${passed}/${scenarios.length} passed`, ...failures].join("\n"),
      failed: failures.length
    };
  } finally {
    await browser.close();
  }
}

let server;
if (!externalUrl) {
  buildStorybook();
  server = await serveStorybook();
}
const baseUrl = externalUrl?.replace(/\/$/, "") ?? `http://127.0.0.1:${server.address().port}`;

try {
  const results = await Promise.all([chromium, firefox, webkit].map((engine) => runChecks(engine, baseUrl)));
  for (const { line } of results) {
    console.log(line);
  }
  process.exitCode = results.some(({ failed }) => failed > 0) ? 1 : 0;
} finally {
  server?.close();
}
