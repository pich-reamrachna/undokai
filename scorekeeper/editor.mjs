import { emptyDraft, eventStandings, finalResults, games, scoreGame, teams } from "./scoring.mjs";

const storageKey = "undokai-2026-scorekeeper";
const entry = document.querySelector("#score-entry");
const completed = document.querySelector("#completed-games");
const eventPoints = document.querySelector("#event-points");
const eventTiebreaks = document.querySelector("#event-tiebreaks");
const eventTiebreakMessage = document.querySelector("#event-tiebreak-message");
const prepare = document.querySelector("#prepare-results");
const preview = document.querySelector("#preview-results");
const status = document.querySelector("#score-status");
const mode = document.body.dataset.releaseMode;
const live = mode === "live" || mode === "cloud";
const places = ["1st", "2nd", "3rd"];
const scoreUnits = { place: ["point", "points"], beanbags: ["beanbag", "beanbags"], wins: ["set win", "set wins"] };
const draft = emptyDraft();
let preparing = false;

if (live) {
  prepare.textContent = "Publish results";
  preview.textContent = "Open public results";
  document.querySelector("#release-hint").textContent = mode === "cloud"
    ? "Publish the finished results when you’re ready. Participants can open the results page on this site."
    : "Publish the finished results when you’re ready. Share the participant link printed in the terminal with people on the same network.";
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
}

function readInput(input) {
  return input.value === "" ? null : Number(input.value);
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(draft));
    status.textContent = "Draft saved.";
  } catch {
    status.textContent = "Draft could not be saved in this browser. Keep this page open until results are prepared.";
  }
  refresh();
}

const cards = games.map((game) => {
  const card = element("section");
  card.className = "results-card";
  const title = element("h2", game.title);
  title.id = game.id + "-title";
  const unit = { place: "Finish place", beanbags: "Beanbags in basket", wins: "Set wins out of 10" }[game.input];
  const table = element("table");
  table.setAttribute("aria-labelledby", title.id);
  const header = table.createTHead().insertRow();
  const labels = ["Team", ...draft[game.id].rounds.map((_, i) => "Round " + (i + 1)), "Points"];
  labels.forEach((label) => {
    const heading = element("th", label);
    heading.scope = "col";
    header.append(heading);
  });
  const body = table.createTBody();
  const roundPlaces = draft[game.id].rounds.map(() => []);
  const pointCells = teams.map((name, team) => {
    const row = body.insertRow();
    const heading = element("th", name);
    heading.scope = "row";
    row.append(heading);
    draft[game.id].rounds.forEach((round, roundIndex) => {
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
  if (game.input === "place") roundPlaces.forEach(reservePlaces);
  const message = element("p");
  message.setAttribute("aria-live", "polite");
  const tiebreaks = element("div");
  card.append(title, element("p", unit), table, message, tiebreaks);
  entry.append(card);
  return { game, pointCells, message, tiebreaks };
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
}

prepare.addEventListener("click", async () => {
  if (!finalResults(draft)) return;
  preparing = true;
  refresh();
  status.textContent = live ? "Publishing results…" : "Preparing public results…";
  try {
    const response = await fetch("/scorekeeper/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    if (!response.ok) throw new Error();
    preview.hidden = false;
    status.textContent = live ? "Results published. Participants can now see them." : "Local snapshot prepared. Open the preview to check the results.";
  } catch {
    status.textContent = live ? "Results could not be published. Check the connection and try again." :
      "Results could not be prepared. Check that the local preview is running and try again.";
  } finally {
    preparing = false;
    refresh();
  }
});

fetch("/api/results", { cache: "no-store" }).then((response) => {
  preview.hidden = !response.ok;
}).catch(() => {});
refresh();
