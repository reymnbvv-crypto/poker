export const WIN_SCORE = 7;
export const CHALLENGES_PER_PLAYER = 3;
export const UP_MINIMUM = 8;
export const SUITS = Object.freeze(["clubs", "diamonds", "hearts", "spades"]);
export const RANKS = Object.freeze([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);

export function createDeck() {
  return SUITS.flatMap((suit) => RANKS.map((rank) => Object.freeze({
    id: `${suit}-${rank}`,
    rank,
    suit,
  })));
}

export function isUp(card) {
  return card.rank >= UP_MINIMUM;
}

export function compareCards(first, second) {
  if (first.rank === 2 && second.rank === 14) return 1;
  if (first.rank === 14 && second.rank === 2) return -1;
  return Math.sign(first.rank - second.rank);
}

function shuffled(cards, random) {
  const result = [...cards];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function createGame(random = Math.random) {
  let deck = shuffled(createDeck(), random);
  const players = [0, 1].map(() => ({
    score: 0,
    challenges: CHALLENGES_PER_PLAYER,
    hand: [],
    selected: null,
  }));
  const history = [];
  let discards = [];
  let revealedDiscards = [];
  let round = 1;
  let lead = 0;
  let turn = lead;
  let phase = "select";
  let challenger = null;
  let winner = null;

  for (let count = 0; count < 2; count += 1) {
    for (const player of players) player.hand.push(deck.pop());
  }

  function legalMoves(seat) {
    if (turn === null || turn !== seat) return [];
    if (phase === "select") return ["select"];
    if (phase === "reply") return ["accept", "yield"];
    if (players[seat].challenges === 0) return ["pass"];
    return ["pass", "challenge"];
  }

  function viewFor(seat = null) {
    const own = seat === 0 || seat === 1 ? players[seat] : null;
    return {
      seat,
      round,
      lead,
      turn,
      phase,
      challenger,
      winner,
      players: players.map(({ score, challenges, hand, selected }) => ({
        score,
        challenges,
        up: hand.filter(isUp).length,
        down: hand.filter((card) => !isUp(card)).length,
        locked: selected !== null,
      })),
      hand: own ? [...own.hand] : [],
      selected: own?.selected ?? null,
      legal: legalMoves(seat),
      history: [...history],
      revealedDiscards: [...revealedDiscards],
    };
  }

  function settle(kind) {
    const cards = kind === "yield" ? null : Object.freeze(players.map(({ selected }) => selected));
    const comparison = cards ? compareCards(...cards) : 0;
    let roundWinner = challenger;
    if (cards) {
      if (comparison === 0) roundWinner = null;
      if (comparison > 0) roundWinner = 0;
      if (comparison < 0) roundWinner = 1;
    }

    let points = 0;
    if (roundWinner !== null) {
      points = kind === "accept" ? 2 : 1;
      players[roundWinner].score += points;
      if (players[roundWinner].score >= WIN_SCORE) winner = roundWinner;
    }

    history.push(Object.freeze({ round, kind, challenger, winner: roundWinner, points, cards }));
    phase = "result";
    turn = null;
  }

  function move(seat, { type, cardId } = {}) {
    if (!legalMoves(seat).includes(type)) return false;

    if (type === "select") {
      const card = players[seat].hand.find(({ id }) => id === cardId);
      if (!card) return false;
      players[seat].selected = card;
      if (seat !== lead) phase = "offer";
      turn = 1 - seat;
      return true;
    }

    if (type === "challenge") {
      players[seat].challenges -= 1;
      challenger = seat;
      turn = 1 - seat;
      phase = "reply";
      return true;
    }

    if (type === "pass" && seat === lead) {
      turn = 1 - seat;
      return true;
    }

    settle(type);
    return true;
  }

  function nextRound() {
    if (phase !== "result" || winner !== null) return false;

    for (const player of players) {
      discards.push(player.selected);
      player.hand = player.hand.filter((card) => card !== player.selected);
      player.selected = null;
    }
    const lastCards = history.at(-1).cards;
    if (lastCards) revealedDiscards.push(...lastCards);

    if (deck.length < players.length) {
      deck = shuffled([...deck, ...discards], random);
      discards = [];
      revealedDiscards = [];
    }

    round += 1;
    lead = 1 - lead;
    players[lead].hand.push(deck.pop());
    players[1 - lead].hand.push(deck.pop());
    turn = lead;
    phase = "select";
    challenger = null;
    return true;
  }

  return { viewFor, move, nextRound };
}
