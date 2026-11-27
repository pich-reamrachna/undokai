"use strict";

(() => {
  const link = document.querySelector("#results-link");
  const output = document.querySelector("#published-results");
  const status = document.querySelector("#results-status");
  if (!link && !output) return;

  const teamShirts = { "White Team": "#fffdf5", "Red Team": "#e04848", "Blue Team": "#4a7fd4" };
  const place = (rank) => translate(["1st", "2nd", "3rd"][rank - 1]);
  let idlePaused = false;

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function drawResultsTitle(title) {
    const glyphs = {
      E: [31, 16, 16, 30, 16, 16, 31],
      V: [17, 17, 17, 17, 17, 10, 4],
      N: [17, 25, 25, 21, 19, 19, 17],
      T: [31, 4, 4, 4, 4, 4, 4],
      R: [30, 17, 17, 30, 20, 18, 17],
      S: [15, 16, 16, 14, 1, 1, 30],
      U: [17, 17, 17, 17, 17, 17, 14],
      L: [16, 16, 16, 16, 16, 16, 31],
    };
    const text = "EVENT RESULTS";
    const canvas = element("canvas");
    canvas.width = text.length * 6 + 1;
    canvas.height = 9;
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    for (const [color, offset] of [["#ed8043", 1], ["#202345", 0]]) {
      ctx.fillStyle = color;
      [...text].forEach((letter, index) => {
        glyphs[letter]?.forEach((row, y) => {
          for (let x = 0; x < 5; x++) {
            if (row & (16 >> x)) ctx.fillRect(index * 6 + x + offset, y + offset, 1, 1);
          }
        });
      });
    }
    title.append(canvas);
    title.classList.add("pixel-title-ready");
  }

  function participant(team, champion) {
    const canvas = element("canvas");
    canvas.className = "result-participant";
    canvas.width = 28;
    canvas.height = 28;
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    const block = (color, x, y, width, height) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    };
    const outline = "#222646";
    const skin = "#f3bf92";
    const shirt = teamShirts[team] ?? "#a0dfe7";

    block(outline, 7, 2, 14, 11);
    block(skin, 9, 5, 10, 7);
    block(shirt, 7, 4, 14, 2);
    block(outline, 11, 7, 1, 2);
    block(outline, 16, 7, 1, 2);
    block("#ab5a58", 12, 10, 4, 1);
    block(outline, 6, 12, 16, 10);
    block(shirt, 8, 13, 12, 7);
    block("#ffe079", 13, 15, 2, 2);

    const armY = champion ? 8 : 13;
    for (const x of [3, 21]) {
      block(outline, x, armY, 4, 8);
      block(skin, x + 1, armY + (champion ? 1 : 4), 2, 3);
      block(shirt, x + 1, armY + (champion ? 4 : 1), 2, 3);
    }
    for (const x of [8, 15]) {
      block(outline, x, 21, 5, 7);
      block("#6c83a5", x + 1, 22, 3, 3);
      block("#fffcf2", x, 26, 5, 1);
    }
    return canvas;
  }

  function fieldScene() {
    const field = element("div");
    field.className = "scene";
    field.setAttribute("aria-hidden", "true");
    for (const layer of ["clouds-far", "clouds-near", "trees", "fence", "track"]) {
      const sprite = element("div");
      sprite.className = "scroll " + layer;
      if (layer === "track") paintTrack(sprite);
      field.append(sprite);
    }
    return field;
  }

  function resultPrompt(showResults) {
    const stage = element("div");
    stage.className = "result-stage result-intro";
    const show = element("button", translate("Show results"));
    show.className = "result-show";
    show.type = "button";
    show.addEventListener("click", showResults);
    stage.append(fieldScene(), show);
    return stage;
  }

  function resultPodium(data, reveal) {
    const stage = element("section");
    stage.className = "result-stage";
    stage.tabIndex = -1;
    stage.setAttribute("aria-label", translate("Event standings"));
    const replay = element("button", translate("Replay podium reveal"));
    replay.className = "result-stage-replay";
    replay.type = "button";
    replay.addEventListener("click", () => {
      stage.classList.add("is-resetting");
      stage.classList.remove("is-revealing");
      void stage.offsetWidth;
      stage.classList.replace("is-resetting", "is-revealing");
    });

    const pause = element("button");
    pause.className = "result-idle-pause";
    pause.type = "button";
    pause.setAttribute("aria-label", translate("Pause idle animation"));
    function updatePause() {
      stage.classList.toggle("is-idle-paused", idlePaused);
      pause.textContent = idlePaused ? "▶" : "Ⅱ";
      pause.title = translate(idlePaused ? "Resume idle animation" : "Pause idle animation");
      pause.setAttribute("aria-pressed", String(idlePaused));
    }
    pause.addEventListener("click", () => {
      idlePaused = !idlePaused;
      updatePause();
    });
    updatePause();

    const controls = element("div");
    controls.className = "result-stage-controls";
    controls.append(replay, pause);

    const podium = element("ol");
    podium.className = "result-podium";
    podium.setAttribute("role", "list");
    const rankedTeams = data.teams.map((name, team) => ({ name, rank: data.places[team], points: data.totals[team] }))
      .sort((a, b) => a.rank - b.rank);
    for (const { name, rank, points } of rankedTeams) {
      const step = element("li");
      step.className = `result-step result-step-${rank}`;
      const figure = element("div");
      figure.className = "result-figure";
      figure.append(participant(name, rank === 1));
      const pedestal = element("div");
      pedestal.className = "result-pedestal";
      const medal = element("span", place(rank));
      medal.className = "result-medal";
      const team = element("strong", translate(name));
      const score = element("span", translate("{points} pts", { points }));
      score.className = "result-score";
      pedestal.append(medal, team, score);
      step.append(figure, pedestal);
      podium.append(step);
    }

    const confetti = element("div");
    confetti.className = "result-confetti";
    confetti.setAttribute("aria-hidden", "true");
    const colors = ["#ffe079", "#4a7fd4", "#e04848", "#fffdf5"];
    for (let i = 0; i < 28; i++) {
      const piece = element("span");
      piece.style.setProperty("--x", `${7 + (i * 31) % 87}%`);
      piece.style.setProperty("--drift", `${(i * 19) % 95 - 47}px`);
      piece.style.setProperty("--drop", `${105 + (i * 17) % 175}px`);
      piece.style.setProperty("--stagger", `${(i * 29) % 250}ms`);
      piece.style.backgroundColor = colors[i % colors.length];
      confetti.append(piece);
    }
    stage.append(fieldScene(), controls, podium, confetti);
    if (reveal) stage.classList.add("is-revealing");
    return stage;
  }

  function resultTable(title, headers, rows, note) {
    const card = element("section");
    card.className = "results-card";
    const table = element("table");
    const heading = element("h3", translate(title));
    table.setAttribute("aria-label", heading.textContent);
    const header = table.createTHead().insertRow();
    for (const label of headers) {
      const cell = element("th", translate(label));
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    for (const [name, ...values] of rows) {
      const row = body.insertRow();
      const team = element("th", translate(name));
      team.scope = "row";
      row.append(team, ...values.map((value) => element("td", value)));
    }
    card.append(heading);
    if (note) card.append(element("p", translate(note)));
    card.append(table);
    return card;
  }

  function render(data, reveal = false) {
    const rows = (places, values) => data.teams.map((name, team) => [name, ...values(team)])
      .sort((a, b) => places[data.teams.indexOf(a[0])] - places[data.teams.indexOf(b[0])]);
    const tables = data.games.map((game) => {
      const rounds = game.rounds.map((_, index) => ["Round 1", "Round 2"][index]);
      const roundUnit = {
        place: "Round columns show points earned by finish order.",
        beanbags: "Round columns show beanbags counted in each basket.",
        wins: "Round columns show set wins.",
      }[game.unit];
      const combined = game.unit === "place" ? [] : ["Total"];
      return resultTable(game.title, ["Team", ...rounds, ...combined, "Place", "Game points"], rows(game.places, (team) => [
        ...game.rounds.map((round) => round[team]),
        ...(combined.length ? [game.totals[team]] : []),
        place(game.places[team]),
        game.points[team],
      ]), roundUnit);
    });
    const details = element("div");
    details.className = "results-grid";
    details.append(...tables);
    const breakdown = element("section");
    breakdown.className = "result-breakdown";
    if (reveal) breakdown.classList.add("is-revealing");
    const heading = element("h2", translate("Round-by-round results"));
    heading.id = "round-results-title";
    breakdown.setAttribute("aria-labelledby", heading.id);
    breakdown.append(heading, details);
    output.replaceChildren(resultPodium(data, reveal), breakdown);
  }

  const title = document.querySelector(".results-title");
  if (title) drawResultsTitle(title);
  const source = document.body.dataset.resultsSource ?? "/api/results";
  let previousSnapshot = "";
  let data;
  let revealed = false;

  function showResults() {
    revealed = true;
    render(data, true);
    output.firstElementChild.focus({ preventScroll: true });
  }

  function showAvailableResults() {
    if (revealed) render(data);
    else output.replaceChildren(resultPrompt(showResults));
    output.hidden = false;
    status.hidden = true;
  }

  function hideUnavailableResults() {
    if (link) link.hidden = true;
    if (!output || output.hidden) return;
    previousSnapshot = "";
    data = undefined;
    revealed = false;
    output.hidden = true;
    output.replaceChildren();
    status.hidden = false;
  }

  if (output) onLanguageChange(() => {
    if (data) showAvailableResults();
  });

  async function loadResults() {
    try {
      const response = await fetch(source, { cache: "no-store" });
      if (!response.ok) {
        if (response.status === 404) hideUnavailableResults();
        return;
      }
      const body = await response.text();
      if (body === previousSnapshot) return;
      const next = JSON.parse(body);
      if (next?.version !== 1 || !Array.isArray(next.games) || !Array.isArray(next.teams)) return;
      const hasUniquePlaces = (places) => Array.isArray(places) && places.length === next.teams.length &&
        next.teams.every((_, index) => places.includes(index + 1));
      if (!hasUniquePlaces(next.places) || next.games.some((game) => !hasUniquePlaces(game.places))) return;
      if (link) link.hidden = false;
      if (output) {
        previousSnapshot = body;
        data = next;
        showAvailableResults();
      }
    } catch {} finally {
      if (output && source === "/api/results") setTimeout(loadResults, 8_000);
    }
  }

  loadResults();
})();
