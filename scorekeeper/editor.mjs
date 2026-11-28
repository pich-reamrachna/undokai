import { emptyDraft, eventStandings, finalResults, games, noSetWinner, normalizeDraft, roundWins, scoreGame, teams } from "./scoring.mjs";

const storageKey = "undokai-2026-scorekeeper";
const syncKey = storageKey + "-sync";
const checkpointKey = storageKey + "-checkpoint";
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
const saveDraftButton = document.querySelector("#save-draft");
const syncStatus = document.querySelector("#draft-sync-status");
const places = ["1st", "2nd", "3rd"];
const scoreUnits = { place: ["point", "points"], beanbags: ["beanbag", "beanbags"], wins: ["set win", "set wins"] };
const draft = emptyDraft();
const sync = { revision: null, ready: false, changed: false, busy: false, edits: 0 };
let preparing = false;
let release = null;
let loadedCheckpoint = false;

if (mode === "live") {
  document.querySelector("#release-hint").textContent =
    "Save a private preview for testing. When you activate results, participants on the event network can see them at the link printed in the terminal.";
}

try {
  const checkpoint = mode === "cloud" ? null : localStorage.getItem(checkpointKey);
  const saved = JSON.parse(checkpoint ?? localStorage.getItem(storageKey));
  Object.assign(draft, normalizeDraft(saved));
  loadedCheckpoint = Boolean(checkpoint && saved);
  if (mode === "cloud" && saved) {
    const metadata = JSON.parse(localStorage.getItem(syncKey));
    sync.revision = metadata?.revision ?? null;
    sync.changed = metadata?.changed ?? games.some(({ id }) => hasScores(draft[id]));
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

function hasScores(entry) {
  return [...entry.rounds, ...(entry.setWinners ?? [])].some((round) => round.some((score) => score !== null));
}

function setWinnerTable(game, gameDraft, roundLabels) {
  const table = element("table");
  table.className = "score-sets";
  table.setAttribute("aria-label", game.title + " set outcomes");
  const header = table.createTHead().insertRow();
  for (const label of ["Set", ...roundLabels]) {
    const cell = element("th", label);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  const inputs = roundLabels.map(() => []);
  for (let set = 0; set < game.max; set++) {
    const row = body.insertRow();
    const heading = element("th", "Set " + (set + 1));
    heading.scope = "row";
    row.append(heading);
    gameDraft.setWinners.forEach((winners, index) => {
      const input = element("select");
      input.setAttribute("aria-label", `${game.title}, ${roundLabels[index]}, set ${set + 1} outcome`);
      input.append(new Option("Pending", ""), ...teams.map((team, index) => new Option(team, index)),
        new Option("No winner", noSetWinner));
      input.value = winners[set] ?? "";
      input.addEventListener("change", () => {
        winners[set] = readInput(input);
        save();
      });
      row.insertCell().append(input);
      inputs[index].push(input);
    });
  }
  return { table, inputs };
}

function persistDraft() {
  localStorage.setItem(storageKey, JSON.stringify(draft));
  if (mode === "cloud") localStorage.setItem(syncKey, JSON.stringify({ revision: sync.revision, changed: sync.changed }));
}

function save(message = "Draft saved in this browser.") {
  sync.changed = true;
  sync.edits++;
  try {
    persistDraft();
    status.textContent = message;
  } catch {
    status.textContent = "Draft could not be saved in this browser. Keep this page open until results are prepared.";
  }
  if (mode === "cloud" && sync.ready && !sync.busy) syncStatus.textContent = "Changes are saved on this device. Save draft to sync them.";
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
  const unit = { place: "Finish place", beanbags: "Beanbags in basket", wins: `Set wins out of ${game.max}` }[game.input];
  const table = element("table");
  table.setAttribute("aria-labelledby", title.id);
  const header = table.createTHead().insertRow();
  const roundLabels = gameDraft.rounds.map((_, i) => "Round " + (i + 1));
  const setEntry = gameDraft.setWinners && setWinnerTable(game, gameDraft, roundLabels);
  const labels = ["Team", ...roundLabels, "Points"];
  labels.forEach((label) => {
    const heading = element("th", label);
    heading.scope = "col";
    header.append(heading);
  });
  const body = table.createTBody();
  const roundInputs = gameDraft.rounds.map(() => []);
  const winCells = gameDraft.rounds.map(() => []);
  const pointCells = teams.map((name, team) => {
    const row = body.insertRow();
    const heading = element("th", name);
    heading.scope = "row";
    row.append(heading);
    gameDraft.rounds.forEach((round, roundIndex) => {
      if (setEntry) {
        winCells[roundIndex].push(row.insertCell());
        return;
      }
      const label = `${game.title}, Round ${roundIndex + 1}, ${name}, ${unit}`;
      const input = game.input === "place" ? placeInput([1, 2, 3], round[team], label) : element("input");
      roundInputs[roundIndex].push(input);
      if (game.input !== "place") {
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
  const updateRoundPlaces = game.input === "place" ? roundInputs.map(reservePlaces) : [];
  reset.addEventListener("click", () => {
    if (!window.confirm(`Reset the draft scores and tiebreaker places for ${game.title}?`)) return;
    gameDraft.rounds.forEach((round) => round.fill(null));
    gameDraft.setWinners?.forEach((round) => round.fill(null));
    gameDraft.tiebreaks = {};
    const inputs = setEntry ? setEntry.table.querySelectorAll("select") : table.querySelectorAll("input, select");
    inputs.forEach((input) => { input.value = ""; });
    updateRoundPlaces.forEach((update) => update());
    save(`${game.title} draft scores reset.`);
    inputs[0]?.focus();
  });
  const message = element("p");
  message.setAttribute("aria-live", "polite");
  const tiebreaks = element("div");
  const legacyNote = setEntry && element("p", "Saved round totals are used until you record a set outcome for that round.");
  card.append(cardHeading, element("p", unit), table);
  if (setEntry) card.append(legacyNote, setEntry.table);
  card.append(message, tiebreaks);
  entry.append(card);
  return { game, pointCells, message, tiebreaks, reset, roundInputs, updateRoundPlaces, setEntry, winCells, legacyNote };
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
    card.reset.disabled = preparing || !hasScores(entry);
    if (card.setEntry) {
      card.winCells.forEach((cells, index) => {
        const wins = roundWins(entry, index);
        cells.forEach((cell, team) => { cell.textContent = wins[team] ?? "—"; });
      });
      card.legacyNote.hidden = !entry.rounds.some((round, index) =>
        round.some((score) => score !== null) && entry.setWinners[index].every((winner) => winner === null));
    }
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

function applySharedDraft(saved) {
  const next = normalizeDraft(saved);
  for (const { game, roundInputs, updateRoundPlaces, tiebreaks, setEntry } of cards) {
    const current = draft[game.id];
    next[game.id].rounds.forEach((round, roundIndex) => {
      round.forEach((score, team) => {
        current.rounds[roundIndex][team] = score;
        if (!setEntry) roundInputs[roundIndex][team].value = score ?? "";
      });
    });
    next[game.id].setWinners?.forEach((round, index) => {
      round.forEach((winner, set) => {
        current.setWinners[index][set] = winner;
        setEntry.inputs[index][set].value = winner ?? "";
      });
    });
    current.tiebreaks = next[game.id].tiebreaks;
    delete tiebreaks.dataset.ties;
    updateRoundPlaces.forEach((update) => update());
  }
  draft.eventTiebreaks = next.eventTiebreaks;
  delete eventTiebreaks.dataset.ties;
  sync.changed = false;
  refresh();
}

async function syncDraft(action, quiet = false) {
  if (sync.busy) return;
  sync.busy = true;
  const isSave = action === "save";
  const savedEdits = sync.edits;
  saveDraftButton.disabled = true;
  if (!quiet) syncStatus.textContent = isSave ? "Saving shared draft…" : "Checking shared draft…";
  try {
    const response = await fetch("/scorekeeper/draft", isSave ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft, revision: sync.revision }),
    } : { cache: "no-store" });
    if (response.status === 409) {
      sync.ready = false;
      syncStatus.textContent = "Another device has a newer draft. Refresh to open the latest saved scores.";
      return;
    }
    if (!response.ok) throw new Error();
    const shared = await response.json();
    if (quiet && sync.ready && shared.revision === sync.revision) return;
    const hasNewEdits = sync.edits !== savedEdits || (quiet && sync.edits > 0 && sync.changed);
    if (!isSave && shared.draft && hasNewEdits) {
      sync.ready = shared.revision === sync.revision;
      syncStatus.textContent = sync.ready ? "Changes on this device are ready to save." :
        "The shared scores changed. Refresh to open the latest saved scores.";
      return;
    }
    if (!isSave && shared.draft) applySharedDraft(shared.draft);
    if (isSave) sync.changed = sync.edits !== savedEdits;
    sync.revision = shared.revision;
    sync.ready = true;
    try { persistDraft(); } catch { /* Browser storage is optional for cloud drafts. */ }
    syncStatus.textContent = sync.changed ? "Changes on this device are ready to save." :
      isSave ? "Shared draft saved. Other organizers will see these scores." :
      shared.draft ? (quiet ? "Shared scores updated." : "Shared draft loaded.") : "No shared draft yet.";
  } catch {
    syncStatus.textContent = quiet ? "Could not check for updated scores. Retrying…" :
      "Could not sync the draft. Check your connection and try again.";
  } finally {
    sync.busy = false;
    saveDraftButton.disabled = !sync.ready;
  }
}

function saveLocalCheckpoint() {
  try {
    localStorage.setItem(checkpointKey, JSON.stringify(draft));
    syncStatus.textContent = "Draft saved in this browser.";
  } catch {
    syncStatus.textContent = "Could not save the draft in this browser.";
  }
}

refresh();
loadVisibility();
if (mode === "cloud") {
  document.querySelector("#draft-sync-title").textContent = "Shared draft";
  document.querySelector("#draft-sync-hint").textContent = "Save at any time to share the latest scores with the other organizers.";
  saveDraftButton.addEventListener("click", () => syncDraft("save"));
  syncDraft("load");
  const checkSharedScores = () => {
    if (!document.hidden) syncDraft("load", true);
  };
  setInterval(checkSharedScores, 5_000);
  document.addEventListener("visibilitychange", checkSharedScores);
} else {
  saveDraftButton.disabled = false;
  saveDraftButton.addEventListener("click", saveLocalCheckpoint);
  if (loadedCheckpoint) syncStatus.textContent = "Saved draft loaded.";
}
