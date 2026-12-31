// League scoring. Kept apart from the game so the table and the database agree.
export const RULES = { places: [5, 3, 1], mostHands: 1, minPlayers: 4 };

// Takes the finishing order and adds points. Everyone tied for most hands won gets that point.
export function scoreGame(places) {
  const most = Math.max(0, ...places.map((p) => p.handsWon));
  return places.map((p) => {
    const mostHands = most > 0 && p.handsWon === most;
    return { ...p, mostHands, points: (RULES.places[p.place - 1] ?? 0) + (mostHands ? RULES.mostHands : 0) };
  });
}

// Adds up a league. `results` has one row per player per game that counts.
export function standings(usernames, results) {
  const rows = new Map(usernames.map((username) => [username, { username, points: 0, games: 0, wins: 0, topThree: 0, mostHands: 0, handsWon: 0, rebuys: 0 }]));
  for (const r of results) {
    if (!rows.has(r.username)) rows.set(r.username, standings([r.username], [])[0]);
    const row = rows.get(r.username);
    row.points += r.points;
    row.games += 1;
    row.wins += r.place === 1 ? 1 : 0;
    row.topThree += r.place <= 3 ? 1 : 0;
    row.mostHands += r.mostHands ? 1 : 0;
    row.handsWon += r.handsWon;
    row.rebuys += r.rebuys;
  }
  const sorted = [...rows.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.username.localeCompare(b.username));
  // Level on points and wins means level in the table.
  let rank = 0;
  return sorted.map((row, i) => {
    const above = sorted[i - 1];
    if (!above || above.points !== row.points || above.wins !== row.wins) rank = i + 1;
    return { ...row, rank };
  });
}
