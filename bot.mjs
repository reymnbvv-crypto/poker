import { WIN_SCORE, compareCards, createDeck, isUp } from "./game.mjs";

function averageCardValue(card, pool) {
  const total = pool.reduce((sum, other) => sum + (compareCards(card, other) + 1) / 2, 0);
  return total / Math.max(pool.length, 1);
}

function possiblePlays(view) {
  const own = view.players[view.seat];
  const opponent = view.players[1 - view.seat];
  const revealed = new Set(view.revealedDiscards.map(({ id }) => id));
  const held = new Set(view.hand.map(({ id }) => id));
  const publicPool = createDeck().filter(({ id }) => !revealed.has(id));
  const unknown = publicPool.filter(({ id }) => !held.has(id));
  const up = publicPool.filter(isUp);
  const down = publicPool.filter((card) => !isUp(card));

  // 從對手看得到的線索估計當下勝率，同時保留較強牌拿到下一輪的可能性。
  const values = unknown.map((card) => {
    const visibleOdds = (own.up * averageCardValue(card, up) + own.down * averageCardValue(card, down)) / 2;
    return visibleOdds - 0.23 * averageCardValue(card, publicPool);
  });
  const weights = unknown.map(() => 0);

  for (let first = 0; first < unknown.length; first += 1) {
    for (let second = first + 1; second < unknown.length; second += 1) {
      const upCount = Number(isUp(unknown[first])) + Number(isUp(unknown[second]));
      if (upCount !== opponent.up) continue;
      const firstShare = Math.max(0.15, Math.min(0.85, 0.5 + values[first] - values[second]));
      weights[first] += firstShare;
      weights[second] += 1 - firstShare;
    }
  }

  const plays = unknown.map((card, index) => {
    const challengeWeight = view.phase === "reply" ? 0.55 + values[index] : 1;
    return { card, weight: weights[index] * challengeWeight };
  });
  return { plays, publicPool };
}

function compareWithPlays(card, plays) {
  let wins = 0;
  let losses = 0;
  let total = 0;
  for (const { card: other, weight } of plays) {
    const comparison = compareCards(card, other);
    if (comparison > 0) wins += weight;
    if (comparison < 0) losses += weight;
    total += weight;
  }
  return total === 0 ? 0 : (wins - losses) / total;
}

export function chooseBotMove(view, random = Math.random) {
  if (view.legal.length === 0) return null;
  if (view.legal[0] === "pass" && !view.legal.includes("challenge")) return { type: "pass" };

  const own = view.players[view.seat];
  const opponent = view.players[1 - view.seat];
  const { plays, publicPool } = possiblePlays(view);

  if (view.phase === "select") {
    const keepWeight = Math.max(own.score, opponent.score) >= WIN_SCORE - 1 ? 0.1 : 0.24;
    const values = view.hand.map((card, index) => {
      const keepValue = averageCardValue(view.hand[1 - index], publicPool);
      return compareWithPlays(card, plays) + keepWeight * keepValue;
    });
    const card = values[1] > values[0] ? view.hand[1] : view.hand[0];
    return { type: "select", cardId: card.id };
  }

  const edge = compareWithPlays(view.selected, plays);
  const variation = (random() - 0.5) * 0.14;
  if (view.phase === "reply") {
    const acceptAt = opponent.score === WIN_SCORE - 2 ? -0.28 : -0.49;
    const accept = opponent.score >= WIN_SCORE - 1 || edge >= acceptAt + variation;
    return { type: accept ? "accept" : "yield" };
  }

  const challengeAt = own.score === WIN_SCORE - 2 ? 0.15 : 0.33;
  const bluff = own.up > opponent.up && edge < 0.04 && own.challenges > 1
    && opponent.score < WIN_SCORE - 1 && random() < 0.16;
  return { type: edge > challengeAt + variation || bluff ? "challenge" : "pass" };
}
