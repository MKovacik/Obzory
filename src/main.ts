import {
  BUILDINGS, MAX_FOREST_TIMBER, RESOURCE_KEYS, SEASONS, VILLAGE_GOAL, WORKER_BUILDINGS, buildingBenefit, buildingLevel,
  buildingStatus, completedWinters, createInitialGameState, forestTimber, forecastSeason, grainAtStore, grainCapacity,
  grainStoreCapacity, housingCapacity, isBridgeLanding, isStaffed, loggingMode, performAction, previewAction, requiresBridge,
  settlementStage, suppliedWinters, timberAtYard, timberCapacity, timberYardCapacity, upgradeChecks, upgradeSpec, usesForestry,
  usesGrain, workBudget,
  workerCapacity, workersAssigned,
  type Action, type ActionPreview, type Building, type BuildingType, type GameMode, type GameState,
  type Resource, type SeasonReport, type Stock,
} from "./game.ts";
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
const cityDialog = element<HTMLDialogElement>("city-dialog");
const moveWorkerDialog = element<HTMLDialogElement>("move-worker-dialog");
const moveWorkerDestination = element<HTMLSelectElement>("move-worker-destination");
const reportDialog = element<HTMLDialogElement>("report-dialog");
const menuDialog = element<HTMLDialogElement>("menu-dialog");
const resourceDialog = element<HTMLDialogElement>("resource-dialog");
const seed = element<HTMLInputElement>("seed");
const gameMode = element<HTMLSelectElement>("game-mode");
const file = element<HTMLInputElement>("import-save");
const status = element("save-status");
const modeNames: Record<GameMode, string> = {
  "open-ended": "Open-ended settlement",
  scenario: "Two-winter challenge",
};
const resourceNames: Record<Resource, string> = {
  food: "Food",
  grain: "Grain",
  wood: "Wood",
  logs: "Logs",
  planks: "Planks",
  stone: "Stone",
  tools: "Tools",
  blocks: "Dressed stone",
};
const resourceDetails: Record<string, string> = {
  "work-points": "Build, gather wood, and respond to events using work points. The budget starts at 6, or 5 in winter. The second and third households, the Town Hall, and its upgrade each add 1 point at the next reset. Spending the last point ends the season.",
  food: "Households eat 1 food per season and 2 in winter. Fields sown in spring produce food at the end of autumn.",
  grain: "Staff fields to harvest grain in autumn. Grain moves to the home pantry or a reachable granary. Households can cook 1 reachable grain for 1 meal.",
  wood: "Use wood for construction and winter heating. Each household needs 2 wood in winter. Select a forest to gather more.",
  logs: "Gather logs from a reachable forest or staff a logging site. Timber yards store logs for winter heating and sawmills.",
  planks: "Staff a sawmill to turn delivered logs into planks. Use planks for construction and toolmaking. Flexible wood from events or older saves can also cover those costs.",
  stone: "Quarries produce stone outside winter. Use it for buildings and toolmaking.",
  tools: "Workshops make tools from wood and stone outside winter. Use tools for the market, Town Hall II, and dressing stone. An established market can trade tools for food.",
  blocks: "Masonry dresses stone using tools after emergency market trades. Keep dressed stone for future civic projects.",
  households: "A house fits one household and House II fits two. A new household can arrive outside winter when housing is available and at least 5 food remains after meals.",
};
const stockUses: Record<Resource, string> = {
  food: "Harvests and trade feed households.",
  grain: "From autumn harvests. Households can cook reachable grain.",
  wood: "From forests for building, toolmaking, and winter heat.",
  logs: "At timber yards for winter heating and sawmills.",
  planks: "From sawmills for building and toolmaking.",
  stone: "From quarries for construction, tools, and masonry.",
  tools: "From workshops for trade, Town Hall II, and masonry.",
  blocks: "From masonry for future civic projects.",
};
let state = createInitialGameState(randomSeed(), "open-ended");
let selected = state.valley.start;
let panel: "build" | "tile" | null = null;
let catalogueTile: number | null = null;
let placement: { building: BuildingType; eligible: number[]; focused: number | null; hovered: number | null } | null = null;
let lastConstruction: { tile: number; message: string } | null = null;
let view: Awaited<ReturnType<typeof mountPreview>> | undefined;
let confirmed: (() => void) | undefined;
let workerMove: { from: number; completed: boolean } | undefined;

interface StaffingChange {
  tile: number;
  assigned: boolean;
  previousClosing: Stock;
}

type SeasonForecast = ReturnType<typeof forecastSeason>;
type SeasonConfirmation = { next: GameState; pending: number; winterMeals?: number };

function resourceName(resource: Resource): string {
  return resource === "wood" && usesForestry(state) ? "Flexible wood" : resourceNames[resource];
}

function visibleResources(ledger?: NonNullable<SeasonReport["stock"]>, grain = usesGrain(state)): Resource[] {
  return RESOURCE_KEYS.filter(resource => {
    if (resource === "grain") return grain;
    if (!usesForestry(state)) return resource !== "logs" && resource !== "planks";
    return resource !== "wood" || (ledger ? Object.values(ledger).some(stock => stock.wood !== 0) : state.wood > 0);
  });
}

function resourceUnit(resource: Resource, amount: number): string {
  return Math.abs(amount) === 1 && (resource === "logs" || resource === "planks" || resource === "tools")
    ? resource.slice(0, -1) : resourceName(resource).toLowerCase();
}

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

function showSeasonForecast(next?: GameState, winterMeals?: number): void {
  const forecast = element("confirm-forecast");
  const report = next?.report;
  const stock = report?.stock;
  forecast.hidden = !stock;
  forecast.textContent = "";
  if (!next || !report || !stock) return;

  const beforeEvents = (resource: Resource) => stock.opening[resource] + (stock.production[resource] - stock.consumption[resource]);
  const forestry = usesForestry(state);
  const grainMode = usesGrain(state);
  const food = beforeEvents("food");
  const grain = beforeEvents("grain");
  const wood = beforeEvents("wood");
  const logs = beforeEvents("logs");
  const shortages = [report.foodNeeded - report.foodUsed, report.woodNeeded - report.woodUsed];
  const missing = shortages.flatMap((amount, index) => amount ? [`${amount} ${index === 0 ? (grainMode ? "meals" : "food") : forestry ? "fuel" : "wood"}`] : []);
  const foodSupply = grainMode ? `${food} ready food, ${grain} grain` : `${food} food`;
  const supplies = forestry ? `${foodSupply}, ${logs} ${resourceUnit("logs", logs)} and ${beforeEvents("planks")} planks` : `${foodSupply} and ${wood} wood`;
  let detail = `Before new events, ${supplies} would remain.`;
  if (forestry && wood > 0) detail += ` Flexible wood remaining: ${wood}.`;
  let warning = missing.length > 0;
  if (missing.length) detail += ` This season is short by ${missing.join(" and ")}.`;
  else if (report.season === "autumn") {
    const needed = next.households * 2;
    detail += ` Winter needs ${needed} ${grainMode ? "meals from ready food or reachable grain" : "food"} and ${needed} ${forestry ? "fuel" : "wood"} for ${next.households} ${next.households === 1 ? "household" : "households"}.`;
    if (winterMeals !== undefined) detail += ` The winter forecast covers ${winterMeals} of ${needed} meals.`;
    warning = (winterMeals ?? food) < needed || wood + (forestry ? logs : 0) < needed;
  }
  forecast.classList.toggle("warning", warning);
  forecast.textContent = detail;
}

function pendingResponses(action?: Action): number {
  return state.events.filter(event => event.pending && (action?.type !== "respond" || event.id !== action.id)).length;
}

function schedule(title: string, detail: string, label: string, callback: () => void, season?: SeasonConfirmation): void {
  element("confirm-title").textContent = title;
  element("confirm-detail").textContent = detail;
  element("confirm-action").textContent = label;
  showSeasonForecast(season?.next, season?.winterMeals);
  const pending = season?.pending ?? 0;
  const decisions = element("confirm-events");
  decisions.hidden = !pending;
  decisions.textContent = pending === 1 ? "One event response remains. Advancing closes it."
    : pending ? `${pending} event responses remain. Advancing closes them.` : "";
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
  element("report-back").textContent = cityDialog.open ? "Back to City" : "Back to map";
  if (!reportDialog.open) reportDialog.showModal();
  reportDialog.scrollTop = 0;
  element("report-title").focus();
}

function costLabel(cost: Pick<ActionPreview, "work" | "wood" | "stone" | "tools" | "flexibleWood">): string {
  const amounts = [`${cost.work} work ${cost.work === 1 ? "point" : "points"}`];
  if (cost.wood && usesForestry(state)) {
    const flexible = cost.flexibleWood && cost.flexibleWood <= state.wood ? cost.flexibleWood : 0;
    const planks = cost.wood - flexible;
    if (planks) amounts.push(`${planks} ${resourceUnit("planks", planks)}`);
    if (flexible) amounts.push(`${flexible} flexible wood`);
  } else if (cost.wood) amounts.push(`${cost.wood} wood`);
  if (cost.stone) amounts.push(`${cost.stone} stone`);
  if (cost.tools) amounts.push(`${cost.tools} ${cost.tools === 1 ? "tool" : "tools"}`);
  return amounts.join(" + ");
}

function announce(message: string): void {
  element("map-announcement").textContent = message;
}

function finalScenarioSeason(): boolean {
  return state.mode === "scenario" && state.season === "winter" && state.year === 2;
}

function buildingName(building: Building): string {
  return `${BUILDINGS[building.type].name}${buildingLevel(building) === 2 ? " II" : ""}`;
}

function submit(action: Action): void {
  const preview = previewAction(state, action);
  if (preview.reason) return;

  const transition = action.type === "end" || (preview.work > 0 && preview.work === state.workPoints);
  let winterMeals: number | undefined;
  const previewWinter = transition && state.season === "autumn" && usesGrain(state)
    ? (winter: Readonly<GameState>) => { winterMeals = forecastSeason(winter).foodUsed; }
    : undefined;
  const next = performAction(state, action, previewWinter);
  if (next === state) return;
  const staffingChange = action.type === "staff"
    ? { tile: action.tile, assigned: action.assigned, previousClosing: forecastSeason(state).closing } : undefined;
  const apply = () => {
    state = next;
    if (action.type === "build" || action.type === "upgrade" || transition) placement = null;
    let construction = "";
    if (action.type === "build" || action.type === "upgrade") {
      const name = buildingName(state.buildings[action.tile]);
      construction = action.type === "build" ? `${name} built.` : `Upgraded to ${name}.`;
      lastConstruction = { tile: action.tile, message: construction };
      if (!cityDialog.open) {
        panel = "tile";
        catalogueTile = null;
        selected = action.tile;
      }
      announce(construction);
    }
    persist();
    update(staffingChange);
    if (action.type === "upgrade" && cityDialog.open) {
      element("city-construction-announcement").textContent = construction;
      cityDialog.querySelector<HTMLButtonElement>(`[data-worker-map="${action.tile}"]`)?.focus();
    } else if (action.type === "upgrade") {
      element("tile-title").focus({ preventScroll: true });
    } else if (action.type === "set-logging") {
      const location = cityDialog.open ? cityDialog : element("tile-panel");
      location.querySelector<HTMLButtonElement>(`[data-logging-site="${action.tile}"][data-logging-mode="${action.mode}"]`)?.focus({ preventScroll: true });
    }
    if (transition) openReport(construction);
    else if (action.type === "respond") element("report-title").focus({ preventScroll: true });
    else if (action.type === "build") canvas.focus();
  };

  if (transition) {
    const final = finalScenarioSeason();
    const title = final ? "Finish the scenario?" : "Advance to the next season?";
    const identity = action.type === "upgrade" ? `Upgrade to ${buildingName(next.buildings[action.tile])}. ` : "";
    const cost = action.type === "end" ? "" : `This action costs ${costLabel(preview)} and uses the rest of your work points. `;
    const label = action.type === "end" ? (final ? "Finish scenario" : "End season") : "Confirm action";
    schedule(title, identity + cost + preview.effect, label, apply, { next, pending: pendingResponses(action), winterMeals });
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
  const cost = costLabel(preview) + (advance ? " · ends season" : "");
  return actionRow(label, cost, preview.effect, () => submit(action), preview.reason);
}

function thumbnail(src: string | undefined, className: string): HTMLImageElement | undefined {
  if (!src) return;
  const image = new Image(192, 144);
  image.src = src;
  image.alt = "";
  image.className = className;
  return image;
}

function stockAmounts(stock: Partial<Stock>, showSign = false): string[] {
  return RESOURCE_KEYS.flatMap(resource => {
    const amount = stock[resource] ?? 0;
    return amount ? [`${showSign ? signed(amount) : amount} ${resourceUnit(resource, amount)}`] : [];
  });
}

function productionFlow(forecast: ReturnType<typeof forecastSeason> | undefined, id: number): string {
  const output = forecast?.byBuilding[id];
  if (!output) return "";
  const made = stockAmounts(output.production);
  const used = stockAmounts(output.consumption);
  return [made.length ? `Makes ${made.join(", ")}.` : "", used.length ? `Uses ${used.join(", ")}.` : ""].filter(Boolean).join(" ");
}

function reserveDelta(before: Stock, after: Stock): string {
  const changes: Partial<Stock> = {};
  for (const resource of RESOURCE_KEYS) changes[resource] = after[resource] - before[resource];
  const amounts = stockAmounts(changes, true);
  return amounts.length ? `Projected reserves ${amounts.join(", ")}.` : "Season reserve change of 0.";
}

type WorkerMoveAction = Extract<Action, { type: "move-worker" }>;

function workerSiteLabel(id: number): string {
  const tile = state.valley.tiles[id];
  return `${buildingName(state.buildings[id])} at hex ${tile.q}, ${tile.r}`;
}

function openWorkerMove(from: number): void {
  const destinations = Object.keys(state.buildings).map(Number)
    .filter(to => !previewAction(state, { type: "move-worker", from, to }).reason);
  if (!destinations.length) return;
  workerMove = { from, completed: false };
  element("move-worker-title").textContent = "Move worker";
  element("move-worker-origin").textContent = `From ${workerSiteLabel(from)}`;
  element("move-worker-picker").hidden = false;
  element("move-worker-cancel").hidden = false;
  element("move-worker-confirm").hidden = false;
  element("move-worker-done").hidden = true;
  moveWorkerDestination.replaceChildren(new Option("Choose a building", ""),
    ...destinations.map(id => new Option(workerSiteLabel(id), String(id))));
  drawWorkerMovePreview();
  moveWorkerDialog.showModal();
  moveWorkerDialog.scrollTop = 0;
  moveWorkerDestination.focus({ preventScroll: true });
}

function selectedWorkerMove(): WorkerMoveAction | undefined {
  if (!workerMove || workerMove.completed || moveWorkerDestination.value === "") return;
  return { type: "move-worker", from: workerMove.from, to: Number(moveWorkerDestination.value) };
}

function drawWorkerMoveComparison(action: WorkerMoveAction, before: GameState, after: GameState): void {
  const phases = [
    { label: "Before", snapshot: before, forecast: forecastSeason(before) },
    { label: "After", snapshot: after, forecast: forecastSeason(after) },
  ] as const;
  const endpoints = [["source", "From", action.from], ["target", "To", action.to]] as const;
  for (const [region, direction, tile] of endpoints) {
    const section = element(`move-worker-${region}`);
    const heading = document.createElement("h3");
    heading.textContent = `${direction} ${workerSiteLabel(tile)}`;
    const comparison = document.createElement("dl");
    for (const { label, snapshot, forecast } of phases) {
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.dataset.movePhase = label.toLowerCase();
      const movement = paragraph(productionFlow(forecast, tile) || "Season output of 0.");
      movement.className = "move-worker-production";
      detail.append(movement, paragraph(buildingStatus(snapshot, tile, forecast)));
      comparison.append(term, detail);
    }
    section.replaceChildren(heading, comparison);
  }
  element("move-worker-preview").hidden = false;
  const reserves = element("move-worker-reserves");
  reserves.hidden = false;
  reserves.textContent = reserveDelta(phases[0].forecast.closing, phases[1].forecast.closing);
}

function drawWorkerMovePreview(): void {
  const action = selectedWorkerMove();
  const projected = action ? performAction(state, action) : state;
  const valid = action !== undefined && projected !== state;
  element<HTMLButtonElement>("move-worker-confirm").disabled = !valid;
  if (valid) drawWorkerMoveComparison(action, state, projected);
  else {
    element("move-worker-preview").hidden = true;
    const reserves = element("move-worker-reserves");
    reserves.hidden = true;
    reserves.textContent = "";
  }
}

moveWorkerDestination.addEventListener("change", drawWorkerMovePreview);
element<HTMLFormElement>("move-worker-form").addEventListener("submit", event => {
  event.preventDefault();
  const action = selectedWorkerMove();
  if (!action || !workerMove) return;
  const before = state;
  submit(action);
  if (state === before) {
    drawWorkerMovePreview();
    return;
  }
  workerMove.completed = true;
  element("move-worker-title").textContent = "Worker moved";
  element("move-worker-picker").hidden = true;
  element("move-worker-cancel").hidden = true;
  element("move-worker-confirm").hidden = true;
  element("move-worker-done").hidden = false;
  drawWorkerMoveComparison(action, before, state);
  moveWorkerDialog.scrollTop = 0;
  element("move-worker-title").focus({ preventScroll: true });
});

element("move-worker-cancel").addEventListener("click", () => moveWorkerDialog.close());
element("move-worker-done").addEventListener("click", () => moveWorkerDialog.close());
moveWorkerDialog.addEventListener("close", () => {
  const previous = workerMove;
  workerMove = undefined;
  if (!previous || !cityDialog.open) return;
  const selector = previous.completed ? `[data-worker-map="${previous.from}"]` : `[data-move-worker="${previous.from}"]`;
  cityDialog.querySelector<HTMLButtonElement>(selector)?.focus();
});

function grainMetrics(grain: NonNullable<SeasonReport["grain"]>, autumn: boolean): HTMLElement {
  const list = document.createElement("dl");
  list.className = "grain-metrics";
  const rows = [
    { key: "harvested", label: "Harvested", amount: grain.harvested },
    { key: "stored", label: "Stored", amount: grain.delivered },
    { key: "spilled", label: "Spilled", amount: grain.lost },
    { key: "cooked", label: "Cooked for meals", amount: grain.cooked },
  ];
  for (const { key, label, amount } of autumn ? rows : rows.slice(-1)) {
    const item = document.createElement("div");
    item.dataset.grainMetric = key;
    item.classList.toggle("grain-loss", key === "spilled" && amount > 0);
    const term = document.createElement("dt");
    term.textContent = label;
    const value = document.createElement("dd");
    value.textContent = `${amount} grain`;
    item.append(term, value);
    list.append(item);
  }
  return list;
}

function drawCityForecast(forecast: SeasonForecast | undefined): void {
  element("city-forecast").hidden = !forecast;
  if (!forecast) return;
  element("city-forecast-period").textContent = `${capitalize(state.season)} · Year ${state.year}, before incoming events`;
  const rows = visibleResources().map(resource => {
    const row = document.createElement("tr");
    row.dataset.forecastResource = resource;
    const name = document.createElement("th");
    name.scope = "row";
    const image = thumbnail(view?.thumbnails.icons.get(resource), "ledger-icon");
    if (image) name.append(image);
    name.append(resourceName(resource));
    row.append(name);
    const made = row.insertCell();
    made.dataset.forecastValue = "made";
    made.textContent = signed(forecast.production[resource]);
    made.classList.toggle("gain", forecast.production[resource] > 0);
    const used = row.insertCell();
    used.dataset.forecastValue = "used";
    used.textContent = signed(-forecast.consumption[resource]);
    const left = row.insertCell();
    left.dataset.forecastValue = "left";
    left.textContent = String(forecast.closing[resource]);
    return row;
  });
  element("city-forecast-values").replaceChildren(...rows);
  const grain = element("city-grain-forecast");
  grain.hidden = !usesGrain(state);
  if (!grain.hidden) {
    const planned = forecast.grain;
    const stranded = forecast.closing.grain - planned.reachableAfterMeals;
    const access = stranded > 0 ? ` ${stranded} grain has no route to an occupied home.` : "";
    const meals = paragraph(`${forecast.foodUsed} of ${forecast.foodNeeded} meals covered. ${planned.reachableAfterMeals} grain remains within reach of homes.${access}`);
    meals.classList.toggle("meal-shortage", forecast.foodUsed < forecast.foodNeeded);
    grain.replaceChildren(grainMetrics(planned, state.season === "autumn"), meals);
  }
  const timber = element("city-timber-forecast");
  timber.hidden = !usesForestry(state);
  if (!timber.hidden) {
    const logs = forecast.timber.fuelReserved;
    const planks = forecast.production.planks;
    const heat = state.season === "winter" ? `Winter heating uses ${forecast.woodUsed} of ${forecast.woodNeeded} fuel needed.`
      : state.season === "autumn" ? `${logs} ${resourceUnit("logs", logs)} set aside toward ${forecast.timber.fuelNeeded} fuel for winter.` : "";
    timber.textContent = [heat, `${planks} ${resourceUnit("planks", planks)} made this season.`].filter(Boolean).join(" ");
  }
}

function upgradeChecklist(tile: number): HTMLLIElement[] {
  return upgradeChecks(state, tile).map(check => {
    const item = document.createElement("li");
    item.dataset.met = String(check.met);
    const status = document.createElement("span");
    status.className = "visually-hidden";
    status.textContent = check.met ? "Met. " : "Needed. ";
    item.append(status, check.label);
    return item;
  });
}

function upgradeDetails(tile: number, entry: "city" | "tile"): HTMLElement | undefined {
  const spec = upgradeSpec(state.buildings[tile]);
  if (!spec || state.outcome) return;
  const action = { type: "upgrade", tile } as const;
  const preview = previewAction(state, action);
  const details = document.createElement("div");
  details.className = "building-upgrade";
  const description = paragraph(spec.description);
  const checks = document.createElement("ul");
  checks.className = "upgrade-checks";
  checks.setAttribute("aria-label", `${spec.name} requirements`);
  checks.append(...upgradeChecklist(tile));
  const cost = paragraph(costLabel(preview));
  cost.className = "upgrade-cost";
  cost.id = `${entry}-upgrade-cost-${tile}`;
  const button = document.createElement("button");
  button.type = "button";
  button.disabled = Boolean(preview.reason);
  button.className = "upgrade-button";
  button.textContent = `Upgrade to ${spec.name}`;
  button.setAttribute(`data-${entry}-upgrade`, String(tile));
  button.setAttribute("aria-describedby", cost.id);
  button.addEventListener("click", () => submit(action));
  details.append(description, checks, cost);
  const note = preview.reason ?? (preview.work === state.workPoints ? "Uses the last work points and ends the season." : "");
  if (note) {
    const notice = paragraph(note);
    notice.className = "upgrade-note";
    notice.id = `${entry}-upgrade-note-${tile}`;
    details.append(notice);
    button.setAttribute("aria-describedby", `${cost.id} ${notice.id}`);
  }
  details.append(button);
  return details;
}

function drawCityGrowth(townHall: number | undefined): void {
  const spec = townHall === undefined ? undefined : upgradeSpec(state.buildings[townHall]);
  const growth = element("city-growth");
  growth.hidden = !spec || Boolean(state.outcome);
  if (growth.hidden || townHall === undefined || !spec) return;
  element("city-growth-description").textContent = spec.description;
  element("city-growth-checks").replaceChildren(...upgradeChecklist(townHall));
  const winters = completedWinters(state);
  element("city-growth-winters").textContent = winters === 0 ? "Finish a winter with enough food and heat."
    : `${suppliedWinters(state)} of ${winters} completed ${winters === 1 ? "winter" : "winters"} fully supplied.`;
  element("city-show-town-hall").dataset.townHall = String(townHall);
}

function loggingControls(tile: number, entry: "city" | "tile"): HTMLElement | undefined {
  if (!usesForestry(state) || state.outcome || state.buildings[tile]?.type !== "logging") return;
  const group = document.createElement("fieldset");
  group.className = "logging-plan";
  const label = document.createElement("legend");
  label.textContent = "Logging assignment";
  group.append(label);
  const selectedMode = loggingMode(state, tile);
  for (const mode of ["harvest", "replant"] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = capitalize(mode);
    button.dataset.loggingSite = String(tile);
    button.dataset.loggingMode = mode;
    button.dataset.loggingEntry = entry;
    button.setAttribute("aria-pressed", String(mode === selectedMode));
    button.addEventListener("click", () => submit({ type: "set-logging", tile, mode }));
    group.append(button);
  }
  return group;
}

function hexName(tile: number): string {
  const { q, r } = state.valley.tiles[tile];
  return `hex ${q}, ${r}`;
}

function timberSiteDetail(tile: number, forecast: SeasonForecast | undefined): string {
  if (!usesForestry(state)) return "";
  const capacity = timberYardCapacity(state, tile);
  if (capacity) {
    const yard = tile === state.valley.start ? "Home timber yard" : "Yard storage";
    return `${yard} holds ${timberAtYard(state, tile)} of ${capacity} logs.`;
  }
  const job = forecast?.timber?.jobs[tile];
  if (!job) return "";
  const forest = job.forest === undefined ? "" : `forest ${hexName(job.forest)}`;
  const yard = job.yard === undefined ? "" : job.yard === state.valley.start ? "the home timber yard" : `the timber yard at ${hexName(job.yard)}`;
  if (job.kind === "replant" && forest) return `Replants ${forest}.`;
  if (job.kind === "harvest" && forest && yard) return `Moves logs from ${forest} to ${yard}.`;
  if (job.kind === "saw" && yard) return `Uses logs stored at ${yard}.`;
  return "";
}

function harvestForecast(current?: SeasonForecast): SeasonForecast | undefined {
  if (!usesGrain(state)) return;
  if (state.season === "autumn") return current ?? forecastSeason(state);
  if (Object.values(state.buildings).some(building => building.type === "field" && building.sown)) {
    return forecastSeason({ ...state, season: "autumn" });
  }
}

function grainSiteDetail(tile: number, current: SeasonForecast | undefined, harvest: SeasonForecast | undefined): string {
  if (!usesGrain(state)) return "";
  const capacity = grainStoreCapacity(state, tile);
  if (capacity) {
    const store = tile === state.valley.start ? "Home pantry" : "Granary storage";
    const stored = grainAtStore(state, tile);
    const deliveries = harvest?.grain.deliveries.filter(delivery => delivery.store === tile)
      .reduce((sum, delivery) => sum + delivery.grain, 0) ?? 0;
    const meals = current?.grain.mealDeliveries.filter(delivery => delivery.store === tile)
      .reduce((sum, delivery) => sum + delivery.grain, 0) ?? 0;
    const storage = `${store} holds ${stored} of ${capacity} grain.`;
    const incoming = deliveries ? ` Autumn preview delivers ${deliveries} grain here.` : "";
    const outgoing = current && !current.grain.reachableStores.includes(tile) ? " No walking route to occupied homes."
      : meals ? ` Households can cook ${meals} grain from here this season.` : "";
    return `${storage}${incoming}${outgoing}`;
  }
  if (!harvest) return "";
  const planned = harvest.grain.harvests[tile];
  if (!planned) return "";
  const title = state.season === "autumn" ? "Harvest forecast" : "Autumn preview with current workers and storage";
  const stores = harvest.grain.deliveries.filter(delivery => delivery.field === tile).map(delivery => {
    const name = delivery.store === state.valley.start ? "the home pantry" : `the granary at ${hexName(delivery.store)}`;
    return `${delivery.grain} to ${name}`;
  });
  const moves = stores.length ? ` Delivers ${stores.join(", ")}.` : "";
  const loss = planned.lost ? ` ${planned.lost} grain spills.` : "";
  const reason = planned.reason ? ` ${planned.reason.replace(/\.$/, "")}.` : "";
  return `${title} shows ${planned.harvested} grain harvested.${moves}${loss}${reason}`;
}

function drawCity(change?: StaffingChange): void {
  const workerSelector = change ? `button[data-worker-tile="${change.tile}"]` : "";
  const previousTop = change ? cityDialog.querySelector(workerSelector)?.getBoundingClientRect().top : undefined;
  const forecast = state.outcome ? undefined : forecastSeason(state);
  const harvest = harvestForecast(forecast);
  const assignedCount = workersAssigned(state);
  const capacity = workerCapacity(state);
  const available = capacity - assignedCount;
  const delta = change && forecast ? reserveDelta(change.previousClosing, forecast.closing) : "";
  const stage = settlementStage(state);
  const buildings = Object.entries(state.buildings);
  const canMove = buildings.some(([id, building]) => WORKER_BUILDINGS.has(building.type) && !isStaffed(state, Number(id)));
  const houses = housingCapacity(state);
  const vacancy = houses - state.households;
  const next = SEASONS[(SEASONS.indexOf(state.season) + 1) % SEASONS.length];
  const finalSeason = finalScenarioSeason();
  element("city-stage").textContent = stage;
  element("city-milestone").textContent = {
    Homestead: "Two households unlock the village buildings.",
    Village: "Three households and a market unlock the Town Hall.",
    Township: "The Town Hall adds one work point at each season reset.",
    City: "Masonry unlocked. The Town Hall adds two work points at each season reset.",
  }[stage];
  element("city-occupancy").textContent = `${state.households} / ${houses}`;
  element("city-housing").textContent = vacancy === 0 ? "All housing occupied"
    : `Room for ${vacancy} more ${vacancy === 1 ? "household" : "households"}`;
  element("city-work").textContent = String(state.workPoints);
  element("city-next-work").textContent = state.outcome ? "Scenario complete" : finalSeason ? "Final season"
    : `${workBudget({ ...state, season: next })} projected for ${next}`;
  element("city-goal").hidden = state.mode !== "scenario";
  element("city-construction-announcement").textContent = "";
  const townHall = buildings.find(([, building]) => building.type === "townHall");
  drawCityGrowth(townHall ? Number(townHall[0]) : undefined);

  const stock = visibleResources().map(resource => {
    const item = document.createElement("div");
    item.dataset.stockResource = resource;
    const label = document.createElement("dt");
    const image = thumbnail(view?.thumbnails.icons.get(resource), "ledger-icon");
    if (image) label.append(image);
    label.append(resourceName(resource));
    const quantity = document.createElement("dd");
    quantity.className = "city-value";
    quantity.textContent = resource === "logs" ? `${state.logs} / ${timberCapacity(state)}`
      : resource === "grain" ? `${state.grain} / ${grainCapacity(state)}` : String(state[resource]);
    const use = document.createElement("dd");
    use.textContent = resource === "wood" && usesForestry(state) ? "Can cover plank costs or winter heating."
      : resource === "food" && usesGrain(state) ? "Ready food is eaten before stored grain." : stockUses[resource];
    item.append(label, quantity, use);
    return item;
  });
  element("city-stock").replaceChildren(...stock);
  element("city-workers-available").textContent = `${available} available`;
  const staffingHint = !state.outcome && !available && canMove ? " Move a worker from a staffed building." : "";
  element("city-workers-assigned").textContent = `${assignedCount} of ${capacity} assigned.${staffingHint}`;
  drawCityForecast(forecast);

  element("city-building-title").textContent = `Buildings (${buildings.length})`;
  const inventory = buildings.map(([key, building]) => {
    const id = Number(key);
    const tile = state.valley.tiles[id];
    const name = buildingName(building);
    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = name;
    const site = document.createElement("span");
    site.className = "city-building-site";
    site.textContent = `Hex ${tile.q}, ${tile.r}`;
    details.append(title, site);
    const needsWorker = WORKER_BUILDINGS.has(building.type);
    const staffed = needsWorker && isStaffed(state, id);
    const benefit = buildingBenefit(state, building.type, id, building);
    const grain = grainSiteDetail(id, forecast, harvest);
    const detailedGrain = Boolean(grain && (building.type === "granary" || building.type === "field"));
    const status = (needsWorker && (!staffed || state.outcome)) || building.type === "timberYard" || detailedGrain
      ? "" : buildingStatus(state, id, forecast);
    details.append(paragraph(benefit));
    if (status && status !== benefit) {
      const current = paragraph(status);
      current.className = "city-building-status";
      details.append(current);
    }
    const timber = timberSiteDetail(id, forecast);
    if (timber) {
      const source = paragraph(timber);
      source.className = "city-building-timber";
      source.dataset.timberSite = String(id);
      details.append(source);
    }
    if (grain) {
      const source = paragraph(grain);
      source.className = "city-building-grain";
      source.dataset.grainSite = String(id);
      details.append(source);
    }
    if (needsWorker) {
      const assignment = paragraph(staffed ? "1 worker assigned" : "No worker assigned");
      assignment.className = "city-building-worker";
      details.append(assignment);
    }
    const flow = productionFlow(forecast, id);
    if (flow) {
      const production = paragraph(flow);
      production.className = "city-building-production";
      details.append(production);
    }
    if (change?.tile === id) {
      const comparison = paragraph(delta);
      comparison.className = "city-building-delta";
      details.append(comparison);
    }
    const upgrade = upgradeDetails(id, "city");
    if (upgrade) details.append(upgrade);
    const logging = loggingControls(id, "city");
    if (logging) details.append(logging);
    const controls = document.createElement("div");
    controls.className = "city-building-controls";
    if (needsWorker && !state.outcome) {
      if (staffed && canMove) {
        const move = document.createElement("button");
        move.type = "button";
        move.textContent = "Move worker";
        move.dataset.moveWorker = String(id);
        move.className = "city-worker-action move-worker";
        move.setAttribute("aria-label", `Move worker from ${workerSiteLabel(id)}`);
        move.setAttribute("aria-haspopup", "dialog");
        move.addEventListener("click", () => openWorkerMove(id));
        controls.append(move);
      }
      const staff = document.createElement("button");
      const action = { type: "staff", tile: id, assigned: !staffed } as const;
      const reason = previewAction(state, action).reason;
      staff.type = "button";
      staff.textContent = staffed ? "Release worker" : "Assign worker";
      staff.className = staffed ? "city-worker-action" : "city-worker-action assign-worker";
      staff.dataset.workerTile = String(id);
      staff.disabled = Boolean(reason);
      if (reason) staff.title = reason;
      staff.setAttribute("aria-label", `${staff.textContent} ${staffed ? "from" : "to"} ${name} at hex ${tile.q}, ${tile.r}`);
      staff.addEventListener("click", () => submit(action));
      controls.append(staff);
    }
    const locate = document.createElement("button");
    locate.type = "button";
    locate.dataset.workerMap = String(id);
    locate.textContent = "Show on map";
    locate.setAttribute("aria-label", `Show ${name} at hex ${tile.q}, ${tile.r} on map`);
    locate.addEventListener("click", () => {
      cityDialog.close();
      placement = null;
      targetTile(id, false);
      view?.revealTile(id);
      canvas.focus();
    });
    controls.append(locate);
    const row = document.createElement("li");
    row.dataset.cityTile = String(id);
    row.tabIndex = -1;
    const art = buildingLevel(building) === 2 && (building.type === "house" || building.type === "townHall")
      ? `${building.type}-2` : building.type;
    const image = thumbnail(view?.thumbnails.cards.get(art), "city-building-art");
    if (image) row.append(image);
    row.append(details, controls);
    return row;
  });
  element("city-buildings").replaceChildren(...inventory);
  if (change) {
    const replacement = cityDialog.querySelector<HTMLButtonElement>(workerSelector);
    replacement?.focus({ preventScroll: true });
    if (replacement && previousTop !== undefined) cityDialog.scrollTop += replacement.getBoundingClientRect().top - previousTop;
    const name = BUILDINGS[state.buildings[change.tile].type].name;
    element("city-staffing-announcement").textContent = `Worker ${change.assigned ? "assigned to" : "released from"} ${name}. ${delta}`;
  } else {
    element("city-staffing-announcement").textContent = "";
  }
}

function signed(amount: number): string {
  if (amount > 0) return `+${amount}`;
  if (amount < 0) return `−${Math.abs(amount)}`;
  return "0";
}

function drawStockReport(stock: NonNullable<SeasonReport["stock"]>, hasGrain: boolean): HTMLElement {
  const section = document.createElement("section");
  section.className = "stock-report";
  const title = document.createElement("h3");
  title.textContent = "Stock added";
  const gains = document.createElement("dl");
  gains.className = "stock-gains";
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const label of ["Resource", "Start", "Made", "Used", "Events", "End", "Net"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const resource of visibleResources(stock, hasGrain)) {
    const eventGains = resource === "food" || resource === "wood"
      ? state.events.reduce((sum, event) => sum + Math.max(0, event[resource]), 0) : 0;
    const added = stock.production[resource] + eventGains;
    const tile = document.createElement("div");
    const label = document.createElement("dt");
    const image = thumbnail(view?.thumbnails.icons.get(resource), "ledger-icon");
    if (image) label.append(image);
    label.append(resourceName(resource));
    const value = document.createElement("dd");
    value.textContent = signed(added);
    if (added > 0) value.classList.add("gain");
    tile.append(label, value);
    gains.append(tile);

    const row = body.insertRow();
    row.dataset.reportResource = resource;
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = resourceName(resource);
    row.append(name);
    const before = stock.opening[resource];
    const after = stock.closing[resource];
    const net = after - before;
    const values = [String(before), signed(stock.production[resource]), signed(-stock.consumption[resource]),
      signed(stock.events[resource]), String(after)];
    for (const value of values) row.insertCell().textContent = value;
    const netCell = row.insertCell();
    netCell.textContent = signed(net);
    if (net > 0) netCell.classList.add("gain");
    if (net < 0) netCell.classList.add("loss");
  }
  const detail = paragraph("The balance includes the season’s production and the immediate effects of new events.");
  detail.className = "stock-report-note";
  const ledger = document.createElement("div");
  ledger.className = "stock-ledger";
  ledger.tabIndex = 0;
  ledger.setAttribute("role", "region");
  ledger.setAttribute("aria-label", "Stock balance by resource");
  ledger.append(table);
  section.append(title, gains, detail, ledger);
  return section;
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
  const fuel = usesForestry(state) ? "fuel" : "wood";
  const harvest = report.grain ? [] : [
    ["Harvest", `${report.harvest} food gathered`],
    ["Storage", `${report.storageLoss} food lost after harvest`],
  ];
  const metrics = [
    ...harvest,
    ["Meals", report.grain ? `${report.foodUsed} of ${report.foodNeeded} meals covered` : `${report.foodUsed} of ${report.foodNeeded} food needed`],
    ["Heating", report.woodNeeded ? `${report.woodUsed} of ${report.woodNeeded} ${fuel} needed` : `No ${fuel} needed this season`],
    ["New households", String(report.arrivals)],
  ];
  for (const [label, value] of metrics) {
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = label;
    detail.textContent = value;
    summary.append(term, detail);
  }
  const stockReport = report.stock ? drawStockReport(report.stock, Boolean(report.grain)) : paragraph("Detailed stock balances are available for newly completed seasons.");
  target.replaceChildren(stockReport, summary);
  if (report.grain) {
    const grain = document.createElement("section");
    grain.className = "grain-report";
    grain.id = "report-grain";
    grain.setAttribute("aria-labelledby", "report-grain-title");
    const grainTitle = document.createElement("h3");
    grainTitle.id = "report-grain-title";
    grainTitle.textContent = "Grain and meals";
    grain.append(grainTitle, grainMetrics(report.grain, report.season === "autumn"));
    target.prepend(grain);
  }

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
      const changes = [event.food && `${signed(event.food)} food`, event.grain && `${signed(event.grain)} grain`, event.wood && `${signed(event.wood)} ${resourceUnit("wood", event.wood)}`].filter(Boolean);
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
  const settlement = settlementStage(state).toLowerCase();
  title.textContent = state.outcome === "success" ? `A self-sufficient ${settlement}` : "The village goal was missed";
  const winters = state.winterShortages === 1 ? "winter" : "winters";
  const shortages = state.winterShortages ? ` Shortages affected ${state.winterShortages} ${winters}.` : " Both winters were supplied.";
  target.replaceChildren(title, paragraph(`After two winters: ${state.households}/${VILLAGE_GOAL.households} households, ${state.food}/${VILLAGE_GOAL.food} food, and ${state.wood}/${VILLAGE_GOAL.wood} wood.${shortages}`));
}

function drawTile(): void {
  const tile = state.valley.tiles[selected];
  const building = state.buildings[selected];
  const forestry = usesForestry(state);
  const grainMode = usesGrain(state);
  const grainTile = grainMode && (selected === state.valley.start || building?.type === "field" || building?.type === "granary");
  const forecast = grainTile || (forestry && (tile.terrain === "forest" || building?.type === "logging" || building?.type === "sawmill"))
    ? forecastSeason(state) : undefined;
  const terrain = capitalize(tile.terrain);
  element("tile-title").textContent = building ? buildingName(building) : terrain;
  const riverside = borders(state.valley.tiles, selected, "river");
  const blockedBank = !building && buildable(tile) && requiresBridge(state, selected);
  const bridgeLanding = !building && isBridgeLanding(state, selected);
  element("tile-details").textContent = [building && terrain, bridgeLanding && "Bridge landing", riverside && "Riverside"].filter(Boolean).join(" · ");
  const confirmation = element("tile-confirmation");
  confirmation.hidden = selected !== lastConstruction?.tile;
  confirmation.textContent = confirmation.hidden ? "" : lastConstruction?.message ?? "";
  const effects = {
    meadow: riverside ? `An open site for construction. Fields beside a river produce more ${grainMode ? "grain" : "food"} and expose supplies to flood events.` : "An open site for construction.",
    forest: forestry ? "Gather logs here for winter heating and sawmills." : "Gather wood here for construction and winter fuel.",
    river: "Build a bridge here to connect the two banks wherever the river has suitable landings.",
    lake: "A lake. Build on a nearby open meadow.",
    hill: "A hillside. Build on a nearby open meadow.",
    mountain: "Rocky ground. Build on a nearby open meadow.",
  };
  const benefit = building ? buildingBenefit(state, building.type, selected, building)
    : bridgeLanding ? "Keep this bridge landing clear for crossing." : effects[tile.terrain];
  element("tile-effect").textContent = benefit;
  let detail = timberSiteDetail(selected, forecast);
  if (forestry && tile.terrain === "forest") {
    const growth = forecast?.timber?.growth[selected];
    const regrowth = growth ? growth.natural + growth.replanted : 0;
    const stand = forestTimber(state, selected);
    const change = regrowth ? `Expected regrowth +${regrowth}${growth?.replanted ? ` (${growth.replanted} from replanting)` : ""}.` : "No regrowth forecast this season.";
    detail = `${stand} of ${MAX_FOREST_TIMBER} standing timber. ${change}`;
  }
  const timber = element("tile-timber");
  timber.textContent = detail;
  timber.hidden = !detail;
  const grain = element("tile-grain");
  grain.textContent = grainTile ? grainSiteDetail(selected, forecast, harvestForecast(forecast)) : "";
  grain.hidden = !grain.textContent;
  const operating = building ? buildingStatus(state, selected, forecast) : "";
  const current = element("tile-building-status");
  current.textContent = operating;
  const detailedGrain = !grain.hidden && (building?.type === "granary" || building?.type === "field");
  current.hidden = !operating || operating === benefit || building?.type === "timberYard" || detailedGrain;
  const actions = element("actions");
  actions.replaceChildren();
  const logging = loggingControls(selected, "tile");
  const upgrade = upgradeDetails(selected, "tile");
  if (logging) {
    actions.append(logging);
  } else if (upgrade) {
    actions.append(upgrade);
  } else if (tile.terrain === "forest") {
    actions.append(gameActionRow(forestry ? "Gather logs" : "Gather wood", { type: "gather", tile: selected }));
  } else if (!building && tile.terrain === "river" && !state.outcome) {
    actions.append(gameActionRow("Build bridge", { type: "build", tile: selected, building: "bridge" }));
  } else if (blockedBank && !state.outcome) {
    element("tile-effect").textContent = "Build a bridge to reach the east bank.";
    const { ids, reason } = buildingLocations(state, "bridge");
    const preview = previewAction(state, { type: "build", tile: ids[0] ?? selected, building: "bridge" });
    actions.append(actionRow("Find a bridge site", costLabel(preview),
      "Highlights river hexes with a landing on each bank.", () => beginPlacement("bridge", ids), reason));
  } else if (buildable(tile) && !building && !bridgeLanding && !state.outcome) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Choose a building";
    button.addEventListener("click", () => showPanel("build", selected));
    actions.append(button);
  }
}

function nearestSite(ids: readonly number[]): number | null {
  const origin = state.valley.tiles[selected];
  let closest: number | null = null;
  let minDistance = Infinity;
  for (const id of ids) {
    const tile = state.valley.tiles[id];
    const q = tile.q - origin.q;
    const r = tile.r - origin.r;
    const distance = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
    if (distance < minDistance) {
      closest = id;
      minDistance = distance;
    }
  }
  return closest;
}

function beginPlacement(building: BuildingType, ids: number[]): void {
  const focusNearest = building === "quarry" || building === "watermill" || building === "bridge"
    || building === "logging" || building === "sawmill" || building === "timberYard";
  const focused = ids.includes(selected) ? selected : focusNearest ? nearestSite(ids) : null;
  if (focused !== null) selected = focused;
  placement = { building, eligible: ids, focused, hovered: null };
  showPanel(null);
  if (focused !== null) view?.revealTile(focused);
  announce(`Placing ${BUILDINGS[building].name}. Pick a highlighted hex, or use the arrow keys and press Enter to build.`);
  canvas.focus();
}

function drawCatalogue(): void {
  const tile = catalogueTile ?? undefined;
  element("build-title").textContent = tile === undefined ? "Choose a building" : "Build on this hex";
  const catalogue = element("build-catalogue");
  catalogue.replaceChildren();
  for (const building of Object.keys(BUILDINGS) as BuildingType[]) {
    if (!usesForestry(state) && (building === "timberYard" || building === "sawmill")) continue;
    const spec = BUILDINGS[building];
    const { ids, reason } = buildingLocations(state, building, tile);
    const card = document.createElement("button");
    card.type = "button";
    card.className = "build-card";
    card.dataset.buildingType = building;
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
    const preview = previewAction(state, { type: "build", tile: tile ?? ids[0] ?? state.valley.start, building });
    cost.textContent = costLabel(preview);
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
      beginPlacement(building, ids);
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
    const tile = placementTarget() ?? placement.eligible[0];
    const preview = previewAction(state, { type: "build", tile, building: placement.building });
    element("placement-name").textContent = `${spec.name} · ${costLabel(preview)}${advance}`;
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
  if (next !== "tile") lastConstruction = null;
  panel = next;
  catalogueTile = tile;
  drawPanels();
  if (next === "build") element("build-title").focus();
}

function targetTile(id: number, place: boolean): void {
  if (selected !== id) lastConstruction = null;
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

function nextObjective(): string {
  if (state.outcome) return state.outcome === "success" ? "Your settlement supplied both winters." : "The two-winter scenario is complete. Open Report to see the result.";
  const buildings = Object.values(state.buildings);
  const forestry = usesForestry(state);
  const grainMode = usesGrain(state);
  const forecast = (forestry || grainMode) && (state.season === "autumn" || state.season === "winter") ? forecastSeason(state) : undefined;
  const winterNeed = state.households * 2;
  const fuel = state.wood + (forestry ? state.logs : 0);
  if (state.season === "winter" && fuel < winterNeed) {
    const planned = forecast?.woodUsed ?? fuel;
    const missing = winterNeed - planned;
    if (missing > 0) return `Gather ${missing} more ${resourceUnit(forestry ? "logs" : "wood", missing)} for winter heat.`;
  }
  if (state.season === "winter" && (grainMode ? forecast?.foodUsed ?? state.food : state.food) < winterNeed) {
    return grainMode ? `Winter needs ${winterNeed} meals. Check grain access, trade and event responses in City and Report.`
      : `Winter meals need ${winterNeed} food. Check trade and event responses.`;
  }
  if (state.season === "spring" && !buildings.some(building => building.type === "field")) {
    return grainMode ? "Sow a field this spring to harvest grain for winter." : "Sow a field this spring to bring in food before winter.";
  }
  if (grainMode && state.season === "autumn" && forecast) {
    if (forecast.grain.lost > 0) return `${forecast.grain.lost} grain may spill. Check field routes and storage room in City.`;
    if (Object.entries(state.buildings).some(([tile, building]) => building.type === "field" && building.sown && !isStaffed(state, Number(tile)))) {
      return "Assign a worker to any unstaffed sown field you want to harvest this autumn.";
    }
  }
  if (housingCapacity(state) < VILLAGE_GOAL.households) {
    return "Build a second house to make room for another household.";
  }
  if (state.season === "autumn") {
    const planned = forecast ? forecast.closing.logs + forecast.closing.wood : fuel;
    const missing = (forecast?.timber.fuelNeeded ?? winterNeed) - planned;
    if (missing > 0) return `Gather ${missing} more ${resourceUnit(forestry ? "logs" : "wood", missing)} before winter.`;
  }
  if (forestry && !buildings.some(building => building.type === "logging")) return "Build a Logging site beside a forest to collect logs each season.";
  if (state.households === 1) return grainMode ? "Keep at least 5 meals’ worth of ready food and reachable grain after meals to attract a household."
    : "Keep at least 5 food after meals for a new household to arrive outside winter.";
  if (forestry && !buildings.some(building => building.type === "sawmill")) return "Build a Sawmill near a timber yard to turn logs into construction planks.";
  if (!buildings.some(building => building.type === "quarry")) return "Build a quarry beside a hill or mountain to start producing stone.";
  const stage = settlementStage(state);
  if (stage === "Township") return "Open City to see what your Town Hall needs to reach the next tier.";
  if (stage === "City" && !buildings.some(building => building.type === "masonry")) {
    return "Build and staff Masonry to turn stone and tools into dressed stone.";
  }
  return "Use City to check reserves and see which buildings are ready to produce.";
}

function update(staffingChange?: StaffingChange): void {
  element("objective").textContent = nextObjective();
  element("season").textContent = `${capitalize(state.season)} · Year ${state.year}`;
  element("work-points").textContent = String(state.workPoints);
  for (const resource of RESOURCE_KEYS) element(resource).textContent = String(state[resource]);
  const forestry = usesForestry(state);
  const grain = usesGrain(state);
  element("game-status").classList.toggle("forestry-status", forestry);
  element("game-status").classList.toggle("grain-status", grain);
  element("grain").closest("button")!.hidden = !grain;
  for (const resource of ["wood", "logs", "planks"] as const) {
    element(resource).closest("button")!.hidden = (resource === "wood") === forestry;
  }
  element("households").textContent = String(state.households);
  element("current-game-mode").textContent = modeNames[state.mode];
  drawPanels();
  drawReport();
  drawOutcome();
  if (cityDialog.open) drawCity(staffingChange);
  const report = element("open-report");
  const pending = pendingResponses();
  const count = element("pending-events");
  report.hidden = !state.report;
  count.hidden = !pending;
  count.textContent = String(pending);
  if (pending) report.setAttribute("aria-label", `Report, ${pending} event ${pending === 1 ? "response" : "responses"} available`);
  else report.removeAttribute("aria-label");
  element<HTMLButtonElement>("end-season").disabled = Boolean(state.outcome);
  element<HTMLButtonElement>("build").disabled = Boolean(state.outcome);
}

element("city-goal").textContent = `Supply both winters and finish with ${VILLAGE_GOAL.households}+ households, ${VILLAGE_GOAL.food}+ food, and ${VILLAGE_GOAL.wood}+ wood.`;
element("end-season").addEventListener("click", () => submit({ type: "end" }));
element("build").addEventListener("click", () => {
  const tile = panel === "tile" && buildable(state.valley.tiles[selected]) && !state.buildings[selected] ? selected : null;
  showPanel(panel === "build" ? null : "build", tile);
});
element("inspect").addEventListener("click", () => showPanel(panel === "tile" ? null : "tile"));
element("close-build").addEventListener("click", () => { showPanel(null); element("build").focus(); });
element("close-tile").addEventListener("click", () => { showPanel(null); element("inspect").focus(); });
element("cancel-placement").addEventListener("click", cancelPlacement);
element("open-city").addEventListener("click", () => {
  drawCity();
  cityDialog.showModal();
  cityDialog.scrollTop = 0;
  element("city-title").focus();
});
element("city-show-buildings").addEventListener("click", () => {
  const heading = element("city-building-title");
  heading.scrollIntoView({ block: "start" });
  heading.focus({ preventScroll: true });
});
element("city-show-town-hall").addEventListener("click", event => {
  const button = event.currentTarget as HTMLButtonElement;
  const townHall = cityDialog.querySelector<HTMLElement>(`[data-city-tile="${button.dataset.townHall}"]`);
  townHall?.scrollIntoView({ block: "start" });
  townHall?.focus({ preventScroll: true });
});
element("game-menu").addEventListener("click", () => {
  gameMode.value = "open-ended";
  menuDialog.showModal();
});
element("open-report").addEventListener("click", () => openReport());
element("center").addEventListener("click", () => view?.center());
element("zoom-in").addEventListener("click", () => view?.scaleZoom(0.8));
element("zoom-out").addEventListener("click", () => view?.scaleZoom(1.25));

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-resource]")) {
  button.addEventListener("click", () => {
    const resource = button.dataset.resource!;
    element("resource-title").textContent = resource === "blocks" ? resourceNames.blocks : button.querySelector("span")!.textContent;
    const reserve = resource === "grain" ? ` ${state.grain} of ${grainCapacity(state)} grain spaces are filled.`
      : resource === "logs" ? ` ${state.logs} of ${timberCapacity(state)} log spaces are filled.`
      : resource === "planks" && state.wood ? ` You also have ${state.wood} flexible wood.` : "";
    const details = resource === "food" && usesGrain(state)
      ? "Each household needs 1 meal per season and 2 in winter. Households use ready food first and cook reachable grain as needed."
      : resource === "households" && usesGrain(state)
        ? "A house fits one household and House II fits two. A household may arrive outside winter when housing is available and ready food plus reachable grain can cover at least 5 more meals."
        : resourceDetails[resource];
    element("resource-detail").textContent = details + reserve;
    resourceDialog.showModal();
  });
}

document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || dialog.open || cityDialog.open || menuDialog.open || reportDialog.open || resourceDialog.open) return;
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
  // An import can finish while a confirmation for the previous valley is open.
  if (dialog.open) {
    confirmed = undefined;
    dialog.close();
  }
  workerMove = undefined;
  if (moveWorkerDialog.open) moveWorkerDialog.close();
  state = next;
  selected = state.valley.start;
  seed.value = String(state.seed);
  panel = null;
  catalogueTile = null;
  placement = null;
  lastConstruction = null;
  persist();
  update();
  if (cityDialog.open) {
    cityDialog.scrollTop = 0;
    element("city-title").focus();
  }
}

element("randomize").addEventListener("click", () => { seed.value = String(randomSeed()); });
element<HTMLFormElement>("new-valley").addEventListener("submit", event => {
  event.preventDefault();
  const nextSeed = seed.valueAsNumber;
  const mode = gameMode.value as GameMode;
  schedule("Start a new valley?", "This replaces the current settlement. Export your save first if you want to keep it.", "Start new valley", () => {
    status.textContent = "New valley started.";
    loadState(createInitialGameState(nextSeed, mode));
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
