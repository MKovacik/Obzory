import { BUILDINGS, VILLAGE_GOAL, buildingBenefit, createInitialGameState, performAction, previewAction, type Action, type BuildingType } from "./game.ts";
import { EVENTS } from "./events.ts";
import { DIRECTIONS, borders, buildable, indexAt } from "./map.ts";
import { buildingLocations } from "./placement.ts";
import { mountPreview } from "./preview.ts";
import { deserializeGame, serializeGame } from "./save.ts";
import "./style.css";

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}

const saveKey = "obzory-historical-v1";
const canvas = element<HTMLCanvasElement>("preview-canvas");
const previewError = element("preview-error");
const dialog = element<HTMLDialogElement>("confirm");
const reportDialog = element<HTMLDialogElement>("report-dialog");
const menuDialog = element<HTMLDialogElement>("menu-dialog");
const resourceDialog = element<HTMLDialogElement>("resource-dialog");
const seed = element<HTMLInputElement>("seed");
const file = element<HTMLInputElement>("import-save");
const status = element("save-status");
const resourceDetails: Record<string, string> = {
  "work-points": "Spend work points on building, gathering wood, and responding to events. Spending the last point ends the season.",
  food: "Households eat 1 food per season and 2 in winter. Fields sown in spring produce food at the end of autumn.",
  wood: "Use wood for construction and winter heating. Each household needs 2 wood in winter. Select a forest to gather more.",
  households: "Each house has room for 1 household. A new household can arrive outside winter if a house is free and at least 5 food remains after the season’s consumption.",
};
let state = createInitialGameState(randomSeed());
let selected = state.valley.start;
let panel: "build" | "tile" | null = null;
let catalogueTile: number | null = null;
let placement: { building: BuildingType; eligible: number[]; focused: number | null; hovered: number | null } | null = null;
let justBuilt: number | null = null;
let view: Awaited<ReturnType<typeof mountPreview>> | undefined;
let confirmed: (() => void) | undefined;

try {
  const saved = localStorage.getItem(saveKey);
  if (saved) {
    state = deserializeGame(saved);
    selected = state.valley.start;
    status.textContent = "Local save restored.";
  }
} catch {
  status.textContent = "Automatic restoration was unavailable. You can import a save file.";
}
seed.value = String(state.seed);

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function persist(): void {
  try {
    localStorage.setItem(saveKey, serializeGame(state));
  } catch {
    status.textContent = "Automatic saving is unavailable in this browser. Use Export save.";
  }
}

function schedule(title: string, detail: string, label: string, callback: () => void): void {
  element("confirm-title").textContent = title;
  element("confirm-detail").textContent = detail;
  element("confirm-action").textContent = label;
  confirmed = callback;
  dialog.returnValue = "";
  dialog.showModal();
}

dialog.addEventListener("submit", event => {
  event.preventDefault();
  const submitter = (event as SubmitEvent).submitter;
  const callback = confirmed;
  confirmed = undefined;
  dialog.close();
  if (submitter instanceof HTMLButtonElement && submitter.value === "confirm") callback?.();
});
dialog.addEventListener("cancel", () => { confirmed = undefined; });

function openReport(construction = ""): void {
  if (!state.report) return;
  element("report-construction").textContent = construction;
  element("report-construction").hidden = !construction;
  if (!reportDialog.open) reportDialog.showModal();
  reportDialog.scrollTop = 0;
  element("report-title").focus();
}

function costLabel(work: number, wood: number): string {
  const points = `${work} work ${work === 1 ? "point" : "points"}`;
  return wood ? `${points} + ${wood} wood` : points;
}

function announce(message: string): void {
  element("map-announcement").textContent = message;
}

function submit(action: Action): void {
  const preview = previewAction(state, action);
  if (preview.reason) return;

  const transition = action.type === "end" || preview.work === state.workPoints;
  const apply = () => {
    const next = performAction(state, action);
    if (next === state) return;
    state = next;
    if (action.type === "build" || transition) placement = null;
    let construction = "";
    if (action.type === "build") {
      panel = "tile";
      catalogueTile = null;
      selected = action.tile;
      justBuilt = action.tile;
      construction = `${BUILDINGS[action.building].name} built.`;
      announce(construction);
    }
    persist();
    update();
    if (transition) openReport(construction);
    else if (action.type === "respond") element("report-title").focus({ preventScroll: true });
    else if (action.type === "build") canvas.focus();
  };

  if (transition) {
    const final = state.season === "winter" && state.year === 2;
    const title = final ? "Finish the scenario?" : "Advance to the next season?";
    const cost = action.type === "end" ? "" : `This action costs ${costLabel(preview.work, preview.wood)} and uses the rest of your work points. `;
    const label = action.type === "end" ? (final ? "Finish scenario" : "End season") : "Confirm action";
    schedule(title, cost + preview.effect, label, apply);
  } else {
    apply();
  }
}

function actionRow(label: string, cost: string, detail: string, run: () => void, unavailable?: string): HTMLElement {
  const row = document.createElement("div");
  row.className = "action-row";
  const button = document.createElement("button");
  button.type = "button";
  button.disabled = Boolean(unavailable);
  button.textContent = `${label} · ${cost}`;
  button.addEventListener("click", run);
  const effect = document.createElement("small");
  effect.textContent = unavailable ?? detail;
  row.append(button, effect);
  return row;
}

function gameActionRow(label: string, action: Action): HTMLElement {
  const preview = previewAction(state, action);
  const advance = !preview.reason && preview.work === state.workPoints;
  const cost = costLabel(preview.work, preview.wood) + (advance ? " · ends season" : "");
  return actionRow(label, cost, preview.effect, () => submit(action), preview.reason);
}

function drawReport(): void {
  const target = element("season-report");
  const report = state.report;
  if (!report) {
    target.replaceChildren();
    return;
  }
  element("report-title").textContent = `${capitalize(report.season)} · Year ${report.year} summary`;
  const summary = document.createElement("dl");
  summary.className = "report-summary";
  const metrics = [
    ["Harvest", `${report.harvest} food gathered`],
    ["Storage", `${report.storageLoss} food lost after harvest`],
    ["Meals", `${report.foodUsed} of ${report.foodNeeded} food needed`],
    ["Heating", report.woodNeeded ? `${report.woodUsed} of ${report.woodNeeded} wood needed` : "No wood needed this season"],
    ["New households", String(report.arrivals)],
  ];
  for (const [label, value] of metrics) {
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = label;
    detail.textContent = value;
    summary.append(term, detail);
  }
  target.replaceChildren(summary);

  if (!state.events.length) return;
  const grid = document.createElement("div");
  grid.className = "event-grid";
  for (const favorable of [true, false]) {
    const list = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = favorable ? "Favorable events" : "Adverse events";
    list.append(heading);
    for (const event of state.events) {
      const card = EVENTS.find(item => item.id === event.id)!;
      if (card.favorable !== favorable) continue;
      const changes = [event.food && `${event.food > 0 ? "+" : ""}${event.food} food`, event.wood && `${event.wood > 0 ? "+" : ""}${event.wood} wood`].filter(Boolean);
      list.append(paragraph(`${card.name} · ${changes.join(", ") || "No change to supplies"}${event.responded ? " · Responded" : ""}`));
      if (event.pending) list.append(gameActionRow(card.response!.label, { type: "respond", id: event.id }));
    }
    grid.append(list);
  }
  target.append(grid);
}

function drawOutcome(): void {
  const target = element("outcome");
  target.hidden = !state.outcome;
  if (!state.outcome) return;
  const title = document.createElement("h3");
  title.textContent = state.outcome === "success" ? "A self-sufficient village" : "The village goal was missed";
  const winters = state.winterShortages === 1 ? "winter" : "winters";
  const shortages = state.winterShortages ? ` Shortages affected ${state.winterShortages} ${winters}.` : " Both winters were supplied.";
  target.replaceChildren(title, paragraph(`After two winters: ${state.households}/${VILLAGE_GOAL.households} households, ${state.food}/${VILLAGE_GOAL.food} food, and ${state.wood}/${VILLAGE_GOAL.wood} wood.${shortages}`));
}

function drawTile(): void {
  const tile = state.valley.tiles[selected];
  const building = state.buildings[selected];
  const terrain = tile.road ? "Road" : capitalize(tile.terrain);
  element("tile-title").textContent = building ? BUILDINGS[building.type].name : terrain;
  const riverside = borders(state.valley.tiles, selected, "river");
  element("tile-details").textContent = [building && terrain, riverside && "Riverside"].filter(Boolean).join(" · ");
  const confirmation = element("tile-confirmation");
  confirmation.hidden = selected !== justBuilt;
  confirmation.textContent = building ? `${BUILDINGS[building.type].name} built.` : "";
  const effects = {
    meadow: riverside ? "An open site for construction. Fields beside a river produce more food and expose supplies to flood events." : "An open site for construction.",
    forest: "Gather wood here for construction and winter fuel.",
    river: "Fields beside the river produce more food and expose supplies to flood events.",
    lake: "A lake. Build on a nearby open meadow.",
    hill: "A hillside. Build on a nearby open meadow.",
    mountain: "Rocky ground. Build on a nearby open meadow.",
  };
  element("tile-effect").textContent = building ? buildingBenefit(state, building.type, selected, building)
    : tile.road ? "The road occupies this hex. Build on a nearby open meadow." : effects[tile.terrain];
  const actions = element("actions");
  actions.replaceChildren();
  if (tile.terrain === "forest") {
    actions.append(gameActionRow("Gather wood", { type: "gather", tile: selected }));
  } else if (buildable(tile) && !building && !state.outcome) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Choose a building";
    button.addEventListener("click", () => showPanel("build", selected));
    actions.append(button);
  }
}

function drawCatalogue(): void {
  const tile = catalogueTile ?? undefined;
  element("build-title").textContent = tile === undefined ? "Choose a building" : "Build on this hex";
  const catalogue = element("build-catalogue");
  catalogue.replaceChildren();
  for (const building of Object.keys(BUILDINGS) as BuildingType[]) {
    const spec = BUILDINGS[building];
    const { ids, reason } = buildingLocations(state, building, tile);
    const card = document.createElement("button");
    card.type = "button";
    card.className = "build-card";
    card.disabled = Boolean(reason);
    const artwork = document.createElement("span");
    artwork.className = "build-art";
    const thumbnail = view?.thumbnails.cards.get(building);
    if (thumbnail) {
      const image = new Image(192, 144);
      image.alt = "";
      image.src = thumbnail;
      artwork.append(image);
    }
    const name = document.createElement("span");
    name.className = "build-name";
    name.textContent = spec.name;
    const cost = document.createElement("span");
    cost.className = "build-cost";
    cost.textContent = costLabel(spec.work, spec.wood);
    const benefit = document.createElement("span");
    benefit.className = "build-benefit";
    benefit.textContent = buildingBenefit(state, building, tile);
    const note = document.createElement("span");
    note.className = "build-note";
    note.textContent = reason ?? (spec.work === state.workPoints ? "Ends the season" : "");
    card.append(artwork, name, cost, benefit, note);
    card.addEventListener("click", () => {
      if (tile !== undefined) {
        submit({ type: "build", tile, building });
        return;
      }
      placement = { building, eligible: ids, focused: ids.includes(selected) ? selected : null, hovered: null };
      showPanel(null);
      announce(`Placing ${spec.name}. Pick a highlighted hex, or use the arrow keys and press Enter to build.`);
      canvas.focus();
    });
    catalogue.append(card);
  }
}

function placementTarget(): number | null {
  return placement?.hovered ?? placement?.focused ?? null;
}

function drawMap(): void {
  view?.show(state, selected, placement && {
    building: placement.building,
    eligible: placement.eligible,
    target: placementTarget(),
  });
}

function describePlacement(): string {
  if (!placement) return "";
  const tile = placementTarget();
  if (tile === null) return "Choose a highlighted hex to build.";
  const { reason, effect } = previewAction(state, { type: "build", tile, building: placement.building });
  return reason ?? effect;
}

function updatePlacement(): void {
  if (!placement) return;
  element("placement-hint").textContent = describePlacement();
  drawMap();
}

function drawPanels(): void {
  element("tile-panel").hidden = panel !== "tile";
  element("build-panel").hidden = panel !== "build";
  element("inspect").setAttribute("aria-expanded", String(panel === "tile"));
  element("build").setAttribute("aria-expanded", String(panel === "build"));
  element("placement").hidden = !placement;
  if (placement) {
    const spec = BUILDINGS[placement.building];
    const advance = spec.work === state.workPoints ? " · ends season" : "";
    element("placement-name").textContent = `${spec.name} · ${costLabel(spec.work, spec.wood)}${advance}`;
    element("placement-hint").textContent = describePlacement();
    const image = element<HTMLImageElement>("placement-image");
    const thumbnail = view?.thumbnails.cards.get(placement.building);
    image.hidden = !thumbnail;
    if (thumbnail) image.src = thumbnail;
  }
  if (panel === "tile") drawTile();
  if (panel === "build") drawCatalogue();
  drawMap();
}

function showPanel(next: typeof panel, tile: number | null = null): void {
  if (next) placement = null;
  if (next !== "tile") justBuilt = null;
  panel = next;
  catalogueTile = tile;
  drawPanels();
  if (next === "build") element("build-title").focus();
}

function targetTile(id: number, place: boolean): void {
  if (selected !== id) justBuilt = null;
  selected = id;
  if (!placement) {
    showPanel("tile");
    return;
  }

  const action: Action = { type: "build", tile: id, building: placement.building };
  const { reason, effect } = previewAction(state, action);
  placement.focused = id;
  placement.hovered = null;
  updatePlacement();
  if (place && !reason) {
    submit(action);
    return;
  }
  announce(reason ?? `${effect} Press Enter to build here.`);
}

function cancelPlacement(): void {
  placement = null;
  drawPanels();
  announce("Placement canceled.");
  element("build").focus();
}

function update(): void {
  element("season").textContent = `${capitalize(state.season)} · Year ${state.year}`;
  element("work-points").textContent = String(state.workPoints);
  element("food").textContent = String(state.food);
  element("wood").textContent = String(state.wood);
  element("households").textContent = String(state.households);
  drawPanels();
  drawReport();
  drawOutcome();
  element("open-report").hidden = !state.report;
  element<HTMLButtonElement>("end-season").disabled = Boolean(state.outcome);
  element<HTMLButtonElement>("build").disabled = Boolean(state.outcome);
}

element("objective").textContent = `Supply both winters and finish with ${VILLAGE_GOAL.households}+ households, ${VILLAGE_GOAL.food}+ food, and ${VILLAGE_GOAL.wood}+ wood.`;
element("end-season").addEventListener("click", () => submit({ type: "end" }));
element("build").addEventListener("click", () => {
  const tile = panel === "tile" && buildable(state.valley.tiles[selected]) && !state.buildings[selected] ? selected : null;
  showPanel(panel === "build" ? null : "build", tile);
});
element("inspect").addEventListener("click", () => showPanel(panel === "tile" ? null : "tile"));
element("close-build").addEventListener("click", () => { showPanel(null); element("build").focus(); });
element("close-tile").addEventListener("click", () => { showPanel(null); element("inspect").focus(); });
element("cancel-placement").addEventListener("click", cancelPlacement);
element("game-menu").addEventListener("click", () => menuDialog.showModal());
element("open-report").addEventListener("click", () => openReport());
element("center").addEventListener("click", () => view?.center());
element("zoom-in").addEventListener("click", () => view?.scaleZoom(0.8));
element("zoom-out").addEventListener("click", () => view?.scaleZoom(1.25));

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-resource]")) {
  button.addEventListener("click", () => {
    element("resource-title").textContent = button.querySelector("span")!.textContent;
    element("resource-detail").textContent = resourceDetails[button.dataset.resource!];
    resourceDialog.showModal();
  });
}

document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || dialog.open || menuDialog.open || reportDialog.open || resourceDialog.open) return;
  if (placement) cancelPlacement();
  else if (panel) {
    const control = panel === "build" ? "build" : "inspect";
    showPanel(null);
    element(control).focus();
  }
});

canvas.addEventListener("keydown", event => {
  if (placement && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    const tile = placementTarget();
    if (tile === null) announce("Choose a highlighted hex to build.");
    else targetTile(tile, true);
    return;
  }
  const direction = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 3, ArrowUp: 4 }[event.key];
  if (direction === undefined) return;
  event.preventDefault();
  const tile = state.valley.tiles[selected];
  const [dq, dr] = DIRECTIONS[direction];
  const next = indexAt(tile.q + dq, tile.r + dr);
  if (next !== undefined) {
    targetTile(next, false);
    view?.revealTile(next);
  }
});

function loadState(next: typeof state): void {
  state = next;
  selected = state.valley.start;
  seed.value = String(state.seed);
  panel = null;
  catalogueTile = null;
  placement = null;
  justBuilt = null;
  persist();
  update();
}

element("randomize").addEventListener("click", () => { seed.value = String(randomSeed()); });
element<HTMLFormElement>("new-valley").addEventListener("submit", event => {
  event.preventDefault();
  const nextSeed = seed.valueAsNumber;
  schedule("Start a new valley?", "This replaces the current settlement. Export your save first if you want to keep it.", "Start new valley", () => {
    status.textContent = "New valley started.";
    loadState(createInitialGameState(nextSeed));
    menuDialog.close();
  });
});

element("export-save").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([serializeGame(state)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `obzory-${state.seed}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = "Save exported.";
});

element("choose-save").addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
  const selectedFile = file.files?.[0];
  file.value = "";
  if (!selectedFile) return;

  let restored: typeof state;
  try {
    if (selectedFile.size > 200_000) throw new Error("This file is not a supported Obzory save.");
    restored = deserializeGame(await selectedFile.text());
  } catch {
    status.textContent = "This file is not a supported Obzory save. Your settlement is unchanged.";
    return;
  }
  status.textContent = "Save loaded.";
  loadState(restored);
});

function showPreview(available: boolean): void {
  canvas.hidden = !available;
  previewError.hidden = available;
  element("loading").hidden = true;
}

canvas.addEventListener("webglcontextlost", () => showPreview(false));
canvas.addEventListener("webglcontextrestored", () => showPreview(true));
update();
try {
  view = await mountPreview(canvas, id => targetTile(id, true), id => {
    if (!placement || placement.hovered === id) return;
    placement.hovered = id;
    updatePlacement();
  });
  for (const [resource, src] of view.thumbnails.icons) {
    const icon = document.querySelector<HTMLImageElement>(`[data-resource="${resource}"] img`)!;
    icon.src = src;
    icon.hidden = false;
  }
  showPreview(true);
  drawPanels();
} catch (error) {
  showPreview(false);
  console.error("Could not start the 3D map.", error);
}
