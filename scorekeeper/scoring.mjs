export const teams = ["White Team", "Red Team", "Blue Team"];

export const games = [
  { id: "typhoon", title: "Typhoon Race", rounds: 2, input: "place", points: [25, 15, 10] },
  { id: "beanbag", title: "Beanbag Toss", rounds: 2, input: "beanbags", max: 100 },
  { id: "centipede", title: "Centipede Race", rounds: 1, input: "place", points: [50, 30, 20] },
  { id: "dondarm", title: "Dondarm Slerk Cher", rounds: 2, input: "wins", max: 10 },
];

const overallPoints = [50, 30, 20];

export function emptyDraft() {
  const draft = Object.fromEntries(games.map((game) => [game.id, {
    rounds: Array.from({ length: game.rounds }, () => teams.map(() => null)),
    tiebreaks: {},
  }]));
  return { ...draft, eventTiebreaks: {} };
}

export function normalizeDraft(source) {
  const draft = emptyDraft();
  const placements = (groups) => Object.fromEntries(Object.entries(groups ?? {})
    .filter(([key, value]) => /^[\d:-]+$/.test(key) && value && typeof value === "object")
    .map(([key, value]) => [key, Object.fromEntries(teams.flatMap((_, team) =>
      [1, 2, 3].includes(value[team]) ? [[team, value[team]]] : []))]));
  for (const { id } of games) {
    const saved = source?.[id];
    const entry = draft[id];
    entry.rounds = entry.rounds.map((round, index) => round.map((_, team) => {
      const score = saved?.rounds?.[index]?.[team];
      return Number.isFinite(score) ? score : null;
    }));
    entry.tiebreaks = placements(saved?.tiebreaks);
  }
  draft.eventTiebreaks = placements(source?.eventTiebreaks);
  return draft;
}

function standings(scores, tiebreaks) {
  const totals = teams.map((_, team) => scores.reduce((sum, row) => sum + row[team], 0));
  const places = totals.map((total) => 1 + totals.filter((other) => other > total).length);
  const ties = [];
  let unresolved = false;

  for (const place of new Set(places)) {
    const tiedTeams = teams.map((_, team) => team).filter((team) => places[team] === place);
    if (tiedTeams.length < 2) continue;
    const breakdowns = tiedTeams.map((team) => scores.map((row) => row[team]).join("-"));
    const key = [place, tiedTeams.join("-"), ...breakdowns].join(":");
    const assigned = tiedTeams.map((team) => tiebreaks?.[key]?.[team]);
    const valid = new Set(assigned).size === tiedTeams.length &&
      assigned.every((rank) => Number.isInteger(rank) && rank >= place && rank < place + tiedTeams.length);
    ties.push({ key, teams: tiedTeams, place, total: totals[tiedTeams[0]] });
    if (valid) tiedTeams.forEach((team, index) => { places[team] = assigned[index]; });
    else unresolved = true;
  }
  return { totals, places, ties, unresolved };
}

export function scoreGame(game, entry) {
  const { rounds, tiebreaks } = entry ?? {};
  if (!Array.isArray(rounds) || rounds.length !== game.rounds ||
      rounds.some((round) => !Array.isArray(round) || round.length !== teams.length)) {
    return { error: "Enter a result for each team in every round." };
  }
  if (rounds.some((round) => round.includes(null))) {
    return { error: "Enter a result for each team in every round." };
  }
  if (game.input === "place") {
    if (rounds.some((round) => round.some((place) => !Number.isInteger(place) || place < 1 || place > teams.length) ||
        new Set(round).size !== teams.length)) {
      return { error: "Assign 1st, 2nd and 3rd once each in every race." };
    }
  } else {
    if (rounds.some((round) => round.some((value) => !Number.isInteger(value) || value < 0 || value > game.max))) {
      return { error: `Use whole numbers from 0 to ${game.max}.` };
    }
    if (game.input === "wins" && rounds.some((round) => round.reduce((sum, wins) => sum + wins, 0) > game.max)) {
      return { error: "The teams can win at most 10 sets combined in a round." };
    }
  }

  const roundScores = rounds.map((round) => game.points ? round.map((place) => game.points[place - 1]) : round);
  const { totals, places, ties, unresolved } = standings(roundScores, tiebreaks);
  const points = game.points ? totals : places.map((place) => overallPoints[place - 1]);
  return {
    ties,
    error: unresolved ? "Enter the official tiebreaker places before this game can be included." : undefined,
    result: { id: game.id, title: game.title, unit: game.input, rounds: roundScores, totals, places, points },
  };
}

export function eventStandings(results, tiebreaks) {
  return standings(results.map((game) => game.points), tiebreaks);
}

export function finalResults(draft) {
  const gamesResults = games.map((game) => scoreGame(game, draft?.[game.id]));
  if (gamesResults.some(({ error }) => error)) return null;
  const results = gamesResults.map(({ result }) => result);
  const { totals, places, unresolved } = eventStandings(results, draft.eventTiebreaks);
  if (unresolved) return null;
  return { version: 1, teams, games: results, totals, places };
}
