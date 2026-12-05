import assert from "node:assert/strict";
import test from "node:test";
import { chooseBotMove } from "./bot.mjs";
import { WIN_SCORE, createGame } from "./game.mjs";

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

test("演算法只在自己可行動時做決策", () => {
  const game = createGame(seededRandom(1));
  assert.equal(chooseBotMove(game.viewFor()), null);
  assert.equal(chooseBotMove(game.viewFor(1)), null);
  const view = game.viewFor(0);
  assert.equal(view.hand.some(({ id }) => id === chooseBotMove(view).cardId), true);
});

test("演算法從玩家視角調用，能合法做完多局完整對決", () => {
  const moves = new Set();
  for (let seed = 1; seed <= 25; seed += 1) {
    const random = seededRandom(seed);
    const game = createGame(random);
    let view = game.viewFor();
    for (let action = 0; action < 200 && view.winner === null; action += 1) {
      if (view.phase === "result") {
        assert.equal(game.nextRound(), true);
      } else {
        const turnView = game.viewFor(view.turn);
        const move = chooseBotMove(turnView, random);
        moves.add(move.type);
        assert.equal(game.move(view.turn, move), true);
      }
      view = game.viewFor();
    }
    assert.notEqual(view.winner, null, `第 ${seed} 組應完成對局`);
    assert.ok(view.players[view.winner].score >= WIN_SCORE);
  }
  assert.deepEqual([...moves].sort(), ["accept", "challenge", "pass", "select", "yield"]);
});
