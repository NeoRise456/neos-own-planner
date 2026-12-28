import { DOTS, createBoard } from "./board.js";

const { core, window: tauriWindow } = window.__TAURI__;
const invoke = core.invoke;
const thisWindow = tauriWindow.getCurrentWindow();
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Between two dots. The last one waits for the installer to finish. */
const PACE = 130;

const board = createBoard($("board"));
let now;

/** `versions`: one, or the old one and the new one. The first action is the main one. */
function show({ title, versions = [], text = "", actions = [] }) {
  $("title").textContent = title;
  $("text").textContent = text;
  $("versions").replaceChildren(...versions.flatMap((v, i) => (i ? [arrow(), number(v)] : [number(v, versions.length > 1)])));
  $("versions").hidden = versions.length === 0;
  $("actions").replaceChildren(
    ...actions.map(([label, run], i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `button ${i ? "ghost" : "primary"}`;
      button.textContent = label;
      button.onclick = run;
      return button;
    }),
  );
  $("actions").firstElementChild?.focus({ focusVisible: false });
}

function number(version, old = false) {
  const span = document.createElement("span");
  span.textContent = version;
  if (old) span.className = "old";
  return span;
}

function arrow() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 14 12");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "to");
  svg.innerHTML = '<path d="M1 6h11M8 2l4 4-4 4" />';
  return svg;
}

function welcome() {
  const closes = now.open ? "NeoPlanner is open. It will close to update." : "";
  if (now.kind === "new") {
    show({
      title: "NeoPlanner",
      versions: [now.version],
      text: "Your tasks, your week and what repeats, on one board.",
      actions: [["Install", install]],
    });
  } else if (now.kind === "update") {
    show({
      title: "Update NeoPlanner",
      versions: [now.installed, now.version],
      text: closes || "Your tasks stay where they are.",
      actions: [["Update", install]],
    });
  } else if (now.kind === "same") {
    show({
      title: "Already installed",
      versions: [now.version],
      text: "This PC has this version.",
      actions: [["Open NeoPlanner", open], ["Install again", install]],
    });
  } else {
    show({
      title: "You have a newer one",
      versions: [now.installed],
      text: `This installer brings ${now.version}, which is older.`,
      actions: [["Open NeoPlanner", open]],
    });
  }
}

async function install() {
  const updating = now.kind !== "new";
  show({ title: updating ? "Updating" : "Installing", versions: [now.version], text: "A few seconds." });
  $("close").disabled = true;
  board.off();
  await wait(350);

  let result;
  const done = invoke("install").then(
    () => (result = { ok: true }),
    (error) => (result = { error: String(error) }),
  );
  let lit = 0;
  while (lit < DOTS - 1 && !result?.error) {
    board.light(lit++);
    await wait(PACE);
  }
  const slow = setTimeout(() => ($("text").textContent = "It's taking longer than usual. Still trying."), 6000);
  await done;
  clearTimeout(slow);
  $("close").disabled = false;
  if (result.error) return failed(result.error, lit);

  board.light(DOTS - 1);
  await wait(500);
  board.finish();
  show({
    title: updating ? "Updated" : "Installed",
    versions: [now.version],
    text: updating ? "Your tasks are where you left them." : "It's in the Start menu and on your desktop.",
    actions: [["Open NeoPlanner", open], ["Close", () => thisWindow.close()]],
  });
}

function failed(why, lit) {
  board.fail(lit);
  show({
    title: "It didn't install",
    text: `${why} Your tasks weren't touched.`,
    actions: [["Try again", install], ["Standard installer", () => invoke("use_standard").catch((e) => failed(String(e), lit))]],
  });
}

function open() {
  invoke("open_app").catch((error) => {
    $("text").textContent = String(error);
  });
}

$("close").onclick = () => thisWindow.close();
$("minimize").onclick = () => thisWindow.minimize();
addEventListener("contextmenu", (e) => e.preventDefault());

now = await invoke("situation");
welcome();
await document.fonts.ready;
await thisWindow.show();
