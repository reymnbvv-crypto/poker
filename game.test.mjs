import assert from "node:assert/strict";
import test from "node:test";
import { CHALLENGES_PER_PLAYER, WIN_SCORE, compareCards, createDeck, createGame } from "./game.mjs";

function unshuffledGame() {
  return createGame(() => 0.9999);
}

function selectCards(game, indexes = [0, 0]) {
  for (let count = 0; count < 2; count += 1) {
    const { turn } = game.viewFor();
    const { hand } = game.viewFor(turn);
    assert.equal(game.move(turn, { type: "select", cardId: hand[indexes[turn]].id }), true);
  }
}

test("通常比較牌點，只有 2 對 A 時反轉，花色等值", () => {
  assert.equal(createDeck().length, 52);
  assert.equal(new Set(createDeck().map(({ id }) => id)).size, 52);
  assert.equal(compareCards({ rank: 2 }, { rank: 14 }), 1);
  assert.equal(compareCards({ rank: 14 }, { rank: 2 }), -1);
  assert.equal(compareCards({ rank: 2 }, { rank: 3 }), -1);
  assert.equal(compareCards({ rank: 14 }, { rank: 13 }), 1);
  assert.equal(compareCards({ rank: 9, suit: "clubs" }, { rank: 9, suit: "hearts" }), 0);
});

test("雙方只能看到自己的牌；無效選牌與越權操作不前進", () => {
  const game = unshuffledGame();
  const initial = game.viewFor();
  const first = game.viewFor(0).hand[0];
  const other = game.viewFor(1).hand[0];
  assert.equal(game.move(1, { type: "select", cardId: other.id }), false);
  assert.equal(game.move(0, { type: "select", cardId: other.id }), false);
  assert.equal(game.move(0, { type: "challenge" }), false);
  assert.equal(game.nextRound(), false);
  assert.deepEqual(game.viewFor(), initial);
  assert.equal(game.move(0, { type: "select", cardId: first.id }), true);
  const secondView = game.viewFor(1);
  assert.equal(secondView.players[0].locked, true);
  assert.deepEqual([secondView.players[0].up, secondView.players[0].down], [2, 0]);
  assert.equal(secondView.selected, null);
  assert.equal(JSON.stringify(secondView).includes(first.id), false);
  assert.deepEqual(game.viewFor().hand, []);
});

test("雙方略過後翻牌得一分，下一回合保留剩牌並交換先手", () => {
  const game = unshuffledGame();
  const hands = [game.viewFor(0).hand, game.viewFor(1).hand];
  selectCards(game);
  assert.equal(game.move(0, { type: "pass" }), true);
  assert.equal(game.move(1, { type: "pass" }), true);
  const result = game.viewFor().history[0];
  assert.deepEqual(result.cards, [hands[0][0], hands[1][0]]);
  assert.equal(result.winner, 0);
  assert.equal(result.points, 1);
  assert.equal(game.nextRound(), true);
  assert.equal(game.viewFor().turn, 1);
  assert.equal(game.viewFor().round, 2);
  assert.deepEqual(game.viewFor().revealedDiscards, result.cards);
  for (const seat of [0, 1]) {
    const { hand, selected } = game.viewFor(seat);
    assert.equal(hand.length, 2);
    assert.equal(hand.includes(hands[seat][1]), true);
    assert.equal(hand.includes(hands[seat][0]), false);
    assert.equal(selected, null);
  }
});

test("讓分時挑戰者得一分，用掉一次挑戰且蓋牌不公開", () => {
  const game = unshuffledGame();
  selectCards(game, [1, 0]);
  const played = [game.viewFor(0).selected, game.viewFor(1).selected];
  assert.equal(compareCards(...played), -1);
  assert.equal(game.move(0, { type: "challenge" }), true);
  assert.deepEqual(game.viewFor(1).legal, ["accept", "yield"]);
  assert.equal(game.move(1, { type: "challenge" }), false);
  assert.equal(game.move(1, { type: "yield" }), true);
  const result = game.viewFor().history[0];
  assert.equal(result.cards, null);
  assert.equal(result.winner, 0);
  assert.equal(result.points, 1);
  assert.equal(game.viewFor().players[0].challenges, CHALLENGES_PER_PLAYER - 1);
  assert.equal(game.nextRound(), true);
  assert.deepEqual(game.viewFor().revealedDiscards, []);
  assert.equal(game.viewFor(0).hand.includes(played[0]), false);
  assert.equal(game.viewFor(1).hand.includes(played[1]), false);
});

test("接受挑戰者也能贏兩分；用完挑戰後無法再次挑戰", () => {
  const game = unshuffledGame();
  selectCards(game, [1, 0]);
  assert.equal(game.move(0, { type: "challenge" }), true);
  assert.equal(game.move(1, { type: "accept" }), true);
  assert.equal(game.viewFor().players[1].score, 2);

  for (let count = 1; count < CHALLENGES_PER_PLAYER; count += 1) {
    assert.equal(game.nextRound(), true);
    selectCards(game);
    if (game.viewFor().turn === 1) assert.equal(game.move(1, { type: "pass" }), true);
    assert.equal(game.move(0, { type: "challenge" }), true);
    assert.equal(game.move(1, { type: "yield" }), true);
  }

  assert.equal(game.nextRound(), true);
  selectCards(game);
  assert.equal(game.move(1, { type: "pass" }), true);
  assert.deepEqual(game.viewFor(0).legal, ["pass"]);
  assert.equal(game.move(0, { type: "challenge" }), false);
});

test("接受挑戰後若同點，雙方不得分，挑戰次數仍扣除", () => {
  let state = 3;
  const game = createGame(() => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 2 ** 32;
  });
  selectCards(game, [0, 1]);
  assert.equal(game.move(0, { type: "challenge" }), true);
  assert.equal(game.move(1, { type: "accept" }), true);
  const view = game.viewFor();
  assert.deepEqual(view.history[0].cards.map(({ rank }) => rank), [14, 14]);
  assert.equal(view.history[0].winner, null);
  assert.deepEqual(view.players.map(({ score }) => score), [0, 0]);
  assert.equal(view.players[0].challenges, CHALLENGES_PER_PLAYER - 1);
});

test("達到門檻後整局結束，後續操作不能再改分", () => {
  const game = unshuffledGame();
  for (let index = 0; index < WIN_SCORE; index += 1) {
    const cards = index === 0 ? [0, 0] : [0, 1];
    selectCards(game, cards);
    const { lead } = game.viewFor();
    assert.equal(game.move(lead, { type: "pass" }), true);
    assert.equal(game.move(1 - lead, { type: "pass" }), true);
    if (game.viewFor().winner !== null) break;
    assert.equal(game.nextRound(), true);
  }
  const ending = game.viewFor();
  assert.equal(ending.winner, 0);
  assert.ok(ending.players[0].score >= WIN_SCORE);
  assert.equal(game.nextRound(), false);
  assert.equal(game.move(0, { type: "pass" }), false);
  assert.deepEqual(game.viewFor(), ending);
});
