import { emptyDraft, eventStandings, finalResults, games, scoreGame, teams } from "./scoring.mjs";

const storageKey = "undokai-2026-scorekeeper";
const entry = document.querySelector("#score-entry");
const completed = document.querySelector("#completed-games");
const eventPoints = document.querySelector("#event-points");
const eventTiebreaks = document.querySelector("#event-tiebreaks");
const eventTiebreakMessage = document.querySelector("#event-tiebreak-message");
const prepare = document.querySelector("#prepare-results");
const toggleResults = document.querySelector("#toggle-results");
const visibility = document.querySelector("#results-visibility");
const preview = document.querySelector("#preview-results");
const status = document.querySelector("#score-status");
const mode = document.body.dataset.releaseMode;
const places = ["1st", "2nd", "3rd"];
const scoreUnits = { place: ["point", "points"], beanbags: ["beanbag", "beanbags"], wins: ["set win", "set wins"] };
const draft = emptyDraft();
let preparing = false;
let release = null;

if (mode === "live") {
  document.querySelector("#release-hint").textContent =
    "Save a private preview for testing. When you activate results, participants on the event network can see them at the link printed in the terminal.";
}

try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  draft.eventTiebreaks = saved?.eventTiebreaks ?? {};
  for (const game of games) {
    const previous = saved?.[game.id];
    const current = draft[game.id];
    current.rounds = current.rounds.map((round, index) =>
      round.map((_, team) => Number.isFinite(previous?.rounds?.[index]?.[team]) ? previous.rounds[index][team] : null));
    current.tiebreaks = previous?.tiebreaks ?? {};
  }
} catch {
  status.textContent = "Saved scores could not be loaded. Check this browser’s storage before recording results.";
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function placeInput(choices, value, label) {
  const input = element("select");
  input.setAttribute("aria-label", label);
  input.append(new Option("—", ""), ...choices.map((place) => new Option(places[place - 1], place)));
  input.value = value ?? "";
  return input;
}

function reservePlaces(inputs) {
  function updateOptions() {
    const taken = new Set(inputs.map((input) => input.value));
    for (const input of inputs) {
      for (const option of input.options) {
        option.disabled = option.value !== "" && option.value !== input.value && taken.has(option.value);
      }
    }
  }

  inputs.forEach((input) => input.addEventListener("change", updateOptions));
  updateOptions();
  return updateOptions;
}

function readInput(input) {
  return input.value === "" ? null : Number(input.value);
}

function save(message = "Draft saved.") {
  try {
    localStorage.setItem(storageKey, JSON.stringify(draft));
    status.textContent = message;
  } catch {
    status.textContent = "Draft could not be saved in this browser. Keep this page open until results are prepared.";
  }
  refresh();
}

const cards = games.map((game) => {
  const gameDraft = draft[game.id];
  const card = element("section");
  card.className = "results-card";
  const title = element("h2", game.title);
  title.id = game.id + "-title";
  const reset = element("button", "Reset scores");
  reset.className = "score-reset";
  reset.type = "button";
  reset.setAttribute("aria-label", "Reset scores for " + game.title);
  const cardHeading = element("div");
  cardHeading.className = "score-card-heading";
  cardHeading.append(title, reset);
  const unit = { place: "Finish place", beanbags: "Beanbags in basket", wins: "Set wins out of 10" }[game.input];
  const table = element("table");
  table.setAttribute("aria-labelledby", title.id);
  const header = table.createTHead().insertRow();
  const labels = ["Team", ...gameDraft.rounds.map((_, i) => "Round " + (i + 1)), "Points"];
  labels.forEach((label) => {
    const heading = element("th", label);
    heading.scope = "col";
    header.append(heading);
  });
  const body = table.createTBody();
  const roundPlaces = gameDraft.rounds.map(() => []);
  const pointCells = teams.map((name, team) => {
    const row = body.insertRow();
    const heading = element("th", name);
    heading.scope = "row";
    row.append(heading);
    gameDraft.rounds.forEach((round, roundIndex) => {
      const label = `${game.title}, Round ${roundIndex + 1}, ${name}, ${unit}`;
      const input = game.input === "place" ? placeInput([1, 2, 3], round[team], label) : element("input");
      if (game.input === "place") {
        roundPlaces[roundIndex].push(input);
      } else {
        input.type = "number";
        input.min = "0";
        input.max = game.max;
        input.step = "1";
        input.setAttribute("aria-label", label);
        input.value = round[team] ?? "";
      }
      input.addEventListener(game.input === "place" ? "change" : "input", () => {
        round[team] = readInput(input);
        save();
      });
      row.insertCell().append(input);
    });
    return row.insertCell();
  });
  const updateRoundPlaces = game.input === "place" ? roundPlaces.map(reservePlaces) : [];
  reset.addEventListener("click", () => {
    if (!window.confirm(`Reset the draft scores and tiebreaker places for ${game.title}?`)) return;
    gameDraft.rounds.forEach((round) => round.fill(null));
    gameDraft.tiebreaks = {};
    const inputs = table.querySelectorAll("input, select");
    inputs.forEach((input) => { input.value = ""; });
    updateRoundPlaces.forEach((update) => update());
    save(`${game.title} draft scores reset.`);
    inputs[0]?.focus();
  });
  const message = element("p");
  message.setAttribute("aria-live", "polite");
  const tiebreaks = element("div");
  card.append(cardHeading, element("p", unit), table, message, tiebreaks);
  entry.append(card);
  return { game, pointCells, message, tiebreaks, reset };
});

function renderTiebreaks(container, assignments, title, ties, units) {
  const key = ties.map((tie) => tie.key).join("|");
  if (key === container.dataset.ties) return;
  container.dataset.ties = key;
  container.replaceChildren(...ties.map((tie) => {
    const fieldset = element("fieldset");
    const unit = units[tie.total === 1 ? 0 : 1];
    fieldset.append(element("legend", title), element("p", `Tied at ${tie.total} ${unit} each.`));
    const choices = tie.teams.map((_, index) => tie.place + index);
    const inputs = tie.teams.map((team) => {
      const label = element("label", teams[team]);
      const input = placeInput(choices, assignments[tie.key]?.[team], title + ", " + teams[team]);
      input.addEventListener("change", () => {
        assignments[tie.key] ??= {};
        assignments[tie.key][team] = readInput(input);
        save();
      });
      label.append(input);
      fieldset.append(label);
      return input;
    });
    reservePlaces(inputs);
    return fieldset;
  }));
}

function refresh() {
  const finished = [];
  for (const card of cards) {
    const entry = draft[card.game.id];
    card.reset.disabled = preparing || !entry.rounds.some((round) => round.some((score) => score !== null));
    const { error, result, ties = [] } = scoreGame(card.game, entry);
    if (card.message.textContent !== (error ?? "Results complete.")) card.message.textContent = error ?? "Results complete.";
    renderTiebreaks(card.tiebreaks, entry.tiebreaks, card.game.title + " tiebreaker places", ties, scoreUnits[card.game.input]);
    card.pointCells.forEach((cell, team) => { cell.textContent = error ? "—" : result.points[team]; });
    if (error) continue;
    finished.push(result);
  }
  const allGamesComplete = finished.length === games.length;
  const event = eventStandings(finished, draft.eventTiebreaks);
  const hasFinalPlaces = allGamesComplete && !event.unresolved;
  completed.textContent = `${finished.length} of ${games.length} games complete`;
  eventPoints.replaceChildren(...teams.map((name, team) => {
    const place = hasFinalPlaces ? places[event.places[team] - 1] + " · " : "";
    return element("p", `${place}${name} · ${event.totals[team]} pts`);
  }));
  eventTiebreakMessage.textContent = allGamesComplete && event.unresolved
    ? "Enter the official event tiebreaker places to prepare results." : "";
  renderTiebreaks(eventTiebreaks, draft.eventTiebreaks, "Event tiebreaker places", allGamesComplete ? event.ties : [], scoreUnits.place);
  prepare.disabled = preparing || !hasFinalPlaces;
  toggleResults.disabled = preparing || !release || (!release.active && !release.saved);
  toggleResults.textContent = release?.active ? "Deactivate results" : "Activate results";
  preview.hidden = !release?.saved;
}

async function loadVisibility() {
  try {
    const response = await fetch("/scorekeeper/visibility", { cache: "no-store" });
    if (!response.ok) throw new Error();
    release = await response.json();
    visibility.textContent = release.active ? "Results are visible to participants." : "Results are hidden from participants.";
  } catch {
    release = null;
    visibility.textContent = "Current visibility could not be checked. Reload to try again.";
  }
  refresh();
}

async function changeRelease(route, payload, message, success) {
  preparing = true;
  refresh();
  status.textContent = message;
  try {
    const response = await fetch("/scorekeeper/" + route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error();
    status.textContent = success;
  } catch {
    status.textContent = "The results could not be updated. Check the connection and try again.";
  } finally {
    await loadVisibility();
    preparing = false;
    refresh();
  }
}

prepare.addEventListener("click", () => {
  if (!finalResults(draft)) return;
  changeRelease("publish", draft, "Saving private preview…", release?.active
    ? "Private preview saved. To release this version, deactivate and then activate results."
    : "Private preview saved. Open it to check your scores before activating results.");
});

toggleResults.addEventListener("click", () => {
  if (!release) return;
  const active = !release.active;
  changeRelease("visibility", { active }, active ? "Activating results…" : "Deactivating results…",
    active ? "Results are now live." : "Results are hidden. Your private preview is still available.");
});

refresh();
loadVisibility();
