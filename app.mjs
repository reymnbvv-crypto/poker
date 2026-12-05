import { CHALLENGES_PER_PLAYER, WIN_SCORE, createGame, isUp } from "./game.mjs";
import { chooseBotMove } from "./bot.mjs";

const app = document.querySelector("#app");
const homeLink = document.querySelector("#home-link");
const rulesDialog = document.querySelector("#rules-dialog");
const leaveDialog = document.querySelector("#leave-dialog");
const suits = {
  clubs: { glyph: "♣", label: "梅花", warm: false },
  diamonds: { glyph: "♦", label: "方塊", warm: true },
  hearts: { glyph: "♥", label: "紅心", warm: true },
  spades: { glyph: "♠", label: "黑桃", warm: false },
};
const faceRanks = { 11: "J", 12: "Q", 13: "K", 14: "A" };

let mode = null;
let game = null;
let readySeat = null;
let pickedCard = null;
let botTimer = 0;

function playerName(seat) {
  if (mode === "local") return `玩家 ${seat + 1}`;
  return seat === 0 ? "你" : "演算法";
}

function rankLabel(card) {
  return faceRanks[card.rank] ?? card.rank;
}

function cardLabel(card) {
  return `${suits[card.suit].label} ${rankLabel(card)}`;
}

function faceContent(card) {
  const { glyph } = suits[card.suit];
  const rank = rankLabel(card);
  return `
    <span class="card-corner corner-top" aria-hidden="true"><b>${rank}</b>${glyph}</span>
    <span class="card-suit" aria-hidden="true">${glyph}</span>
    <span class="card-corner corner-bottom" aria-hidden="true"><b>${rank}</b>${glyph}</span>`;
}

function faceCard(card, extraClass = "") {
  const palette = suits[card.suit].warm ? "warm-card" : "";
  return `<div class="playing-card card-face ${palette} ${extraClass}" role="img" aria-label="${cardLabel(card)}">${faceContent(card)}</div>`;
}

function backCard(extraClass = "") {
  return `<div class="playing-card card-back ${extraClass}" aria-hidden="true"><span></span></div>`;
}

function lobbyMarkup() {
  return `
    <section class="lobby-hero" aria-labelledby="lobby-title">
      <div class="hero-copy">
        <p class="eyebrow"><span class="status-dot" aria-hidden="true"></span> 雙人策略牌局</p>
        <h1 id="lobby-title" class="hero-title" tabindex="-1" data-focus>盲牌<span>對決</span></h1>
        <p class="hero-description">看對手的高低牌線索，從手上選一張。<br class="desktop-break">蓋牌以後，再決定這回合值不值得挑戰。</p>
        <div class="lobby-actions">
          <button class="button button-primary" type="button" data-action="bot"><span class="mode-icon bot-icon" aria-hidden="true"></span> 演算法對戰</button>
          <button class="button button-outline" type="button" data-action="local"><span class="mode-icon local-icon" aria-hidden="true"></span> 同機雙人</button>
        </div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="hero-rings"></div>
        <div class="hero-cards">
          ${faceCard({ rank: 14, suit: "spades" }, "hero-card hero-ace")}
          ${faceCard({ rank: 2, suit: "hearts" }, "hero-card hero-two")}
        </div>
        <span class="art-spark art-spark-top">✦</span>
        <span class="art-spark art-spark-bottom">✧</span>
      </div>
    </section>
    <dl class="lobby-facts" aria-label="對局速覽">
      <div class="lobby-fact"><span class="fact-icon fact-hand" aria-hidden="true"></span><div><dt>起手牌</dt><dd><b>2</b> 張</dd></div></div>
      <div class="lobby-fact"><span class="fact-icon fact-challenge" aria-hidden="true"></span><div><dt>每人挑戰</dt><dd><b>${CHALLENGES_PER_PLAYER}</b> 次</dd></div></div>
      <div class="lobby-fact"><span class="fact-icon fact-score" aria-hidden="true"></span><div><dt>勝利門檻</dt><dd><b>${WIN_SCORE}</b> 分</dd></div></div>
    </dl>`;
}

function seatMarkup(player, seat, turn) {
  const scoreSteps = Array.from({ length: WIN_SCORE }, (_, index) => (
    `<span class="${index < player.score ? "step-filled" : ""}"></span>`
  )).join("");
  return `
    <section class="seat seat-${seat} ${seat === turn ? "seat-active" : ""}" aria-label="${playerName(seat)}的公開資訊">
      <div class="seat-heading">
        <span class="seat-marker" aria-hidden="true"></span>
        <h2>${playerName(seat)}</h2>
        <p class="seat-score"><strong>${player.score}</strong><span> 分</span></p>
      </div>
      <div class="score-steps" aria-hidden="true">${scoreSteps}</div>
      <div class="seat-meta">
        <span class="clue clue-up">UP <b>${player.up}</b></span>
        <span class="clue clue-down">DOWN <b>${player.down}</b></span>
        <span class="seat-challenges">挑戰 <strong>${player.challenges}</strong>/${CHALLENGES_PER_PLAYER}</span>
      </div>
    </section>`;
}

function pickMarkup(card) {
  const picked = pickedCard === card.id;
  const group = isUp(card) ? "UP" : "DOWN";
  return `
    <div class="hand-option">
      <button class="playing-card card-face hand-card ${suits[card.suit].warm ? "warm-card" : ""}"
        type="button" data-action="pick" data-card-id="${card.id}" aria-pressed="${picked}"
        aria-label="${cardLabel(card)}，${group}">${faceContent(card)}</button>
      <span class="clue clue-${group.toLowerCase()}" aria-hidden="true">${group}</span>
    </div>`;
}

function selectMarkup(view) {
  return `
    <div class="stage-content">
      <p class="eyebrow stage-eyebrow">${playerName(view.seat)} · 選牌</p>
      <h2 class="stage-title" tabindex="-1" data-focus>選一張牌</h2>
      <p class="stage-description">另一張會留到下一回合。</p>
      <div class="hand" role="group" aria-label="你的手牌">${view.hand.map(pickMarkup).join("")}</div>
      <button class="button button-primary" type="button" data-action="lock" ${pickedCard ? "" : "disabled"}>確認出牌</button>
    </div>`;
}

function challengeMarkup(view) {
  const isReply = view.phase === "reply";
  const canChallenge = view.legal.includes("challenge");
  const title = isReply ? `${playerName(view.challenger)} 發起挑戰` : "這回合要挑戰嗎？";
  const description = isReply
    ? "接受就翻牌爭取 2 分。讓分則由對手得 1 分。"
    : "發起挑戰用掉一次機會，對手接受後，這回合值 2 分。";
  const actions = isReply
    ? `<button class="button button-primary" type="button" data-action="accept">接受挑戰</button>
       <button class="button button-outline" type="button" data-action="yield">讓出 1 分</button>`
    : `<button class="button button-primary" type="button" data-action="challenge" ${canChallenge ? "" : "disabled"}>發起挑戰</button>
       <button class="button button-outline" type="button" data-action="pass">略過挑戰</button>`;
  return `
    <div class="stage-content">
      <p class="eyebrow stage-eyebrow">${playerName(view.seat)} · ${isReply ? "回應" : "決策"}</p>
      <h2 class="stage-title" tabindex="-1" data-focus>${title}</h2>
      <p class="stage-description">${canChallenge || isReply ? description : "挑戰機會已用完，這次可以略過。"}</p>
      <figure class="locked-choice">
        ${faceCard(view.selected, "locked-card")}
        <figcaption>你的蓋牌</figcaption>
      </figure>
      <div class="stage-actions">${actions}</div>
    </div>`;
}

function waitingMarkup(view) {
  const bot = mode === "bot";
  let description = "準備好後，再顯示你的這一手。";
  if (bot) {
    description = "正在根據公開線索選牌。";
    if (view.phase !== "select") description = "正在考慮是否挑戰或接受。";
  }
  return `
    <div class="stage-content waiting-content">
      <p class="eyebrow stage-eyebrow">${bot ? "演算法對戰" : "同機交接"}</p>
      <h2 class="stage-title" tabindex="-1" data-focus>${bot ? "演算法思考中" : `請把裝置交給${playerName(view.turn)}`}</h2>
      <p class="stage-description">${description}</p>
      <div class="waiting-cards" aria-hidden="true">${backCard()}${backCard()}</div>
      ${bot ? `<div class="thinking" aria-hidden="true"><span></span><span></span><span></span></div>` : `<button class="button button-primary" type="button" data-action="ready">${view.phase === "select" ? "顯示我的手牌" : "顯示我的蓋牌"}</button>`}
    </div>`;
}

function roundMessage(result) {
  if (result.winner === null) return "同點平手";
  if (result.kind === "yield") return "讓分結算";
  if (result.kind === "accept") return "挑戰翻牌";
  return "一般翻牌";
}

function resultMarkup(view) {
  const result = view.history.at(-1);
  const matchEnded = view.winner !== null;
  let title = "這回合平手";
  if (result.winner !== null) title = `${playerName(result.winner)} 獲得 ${result.points} 分`;
  if (matchEnded) title = `${playerName(view.winner)} 贏得這局`;
  let description = roundMessage(result);
  if (result.kind === "yield") description = "本回合透過讓分結算，雙方牌面保持隱藏。";
  const cards = [0, 1].map((seat) => `
    <figure class="result-player">
      ${result.cards ? faceCard(result.cards[seat], "result-card") : backCard("result-card")}
      <figcaption><span class="caption-dot seat-color-${seat}" aria-hidden="true"></span>${playerName(seat)}</figcaption>
    </figure>`);
  const actions = matchEnded
    ? `<button class="button button-primary" type="button" data-action="rematch">再玩一局</button>
       <button class="button button-outline" type="button" data-action="home">返回選單</button>`
    : `<button class="button button-primary" type="button" data-action="next">下一回合 <span aria-hidden="true">→</span></button>`;
  return `
    <div class="stage-content">
      <p class="eyebrow stage-eyebrow">${matchEnded ? "整局結束" : "回合結算"}</p>
      <h2 class="stage-title" tabindex="-1" data-focus>${title}</h2>
      <p class="stage-description">${description}</p>
      <div class="result-cards">${cards[0]}<span class="versus" aria-hidden="true">VS</span>${cards[1]}</div>
      <div class="stage-actions">${actions}</div>
    </div>`;
}

function historyMarkup(history) {
  if (history.length === 0) {
    return `<p class="history-empty">第一回合結算後，得分和翻開的牌會出現在這裡。</p>`;
  }
  return `<ol class="history-list">${history.slice(-8).reverse().map((result) => {
    const who = result.winner === null ? "平手" : playerName(result.winner);
    const cards = result.cards ? result.cards.map((card) => (
      `<span class="history-card ${suits[card.suit].warm ? "history-card-warm" : ""}" role="img" aria-label="${cardLabel(card)}">${suits[card.suit].glyph}${rankLabel(card)}</span>`
    )).join("<span aria-hidden=\"true\"> · </span>") : "蓋牌";
    return `
      <li class="history-item">
        <div class="history-summary"><span>第 ${result.round} 回合</span><span class="history-points">${result.points ? `+${result.points}` : "0"}</span></div>
        <div class="history-detail"><strong>${who}</strong><span>${cards}</span></div>
      </li>`;
  }).join("")}</ol>`;
}

function activeSeat(view) {
  if (mode === "bot") return view.turn === 0 ? 0 : null;
  return readySeat === view.turn ? readySeat : null;
}

function tableMarkup(view) {
  const seat = activeSeat(view);
  let stage;
  if (view.phase === "result") {
    stage = resultMarkup(view);
  } else if (seat === null) {
    stage = waitingMarkup(view);
  } else {
    const privateView = game.viewFor(seat);
    stage = view.phase === "select" ? selectMarkup(privateView) : challengeMarkup(privateView);
  }

  return `
    <div class="match-heading">
      <h1><span class="status-dot" aria-hidden="true"></span> ${mode === "bot" ? "演算法對戰" : "同機雙人"}</h1>
      <span>先達 <b>${WIN_SCORE}</b> 分獲勝</span>
    </div>
    <div class="match-layout">
      <section class="table" aria-label="牌桌">
        <div class="scoreboard">
          ${seatMarkup(view.players[0], 0, view.turn)}
          <p class="round-number">第 <strong>${view.round}</strong> 回合</p>
          ${seatMarkup(view.players[1], 1, view.turn)}
        </div>
        <div class="table-stage">${stage}</div>
      </section>
      <aside class="history-panel" aria-labelledby="history-title">
        <h2 id="history-title">回合紀錄</h2>
        ${historyMarkup(view.history)}
      </aside>
    </div>`;
}

function render(focus = false, focusCard = null) {
  homeLink.hidden = !game;
  app.innerHTML = game ? tableMarkup(game.viewFor()) : lobbyMarkup();
  if (!focus || document.querySelector("dialog[open]")) return;
  const target = focusCard
    ? app.querySelector(`[data-card-id="${focusCard}"]`)
    : app.querySelector("[data-focus]");
  target?.focus({ preventScroll: true });
}

function afterAction() {
  readySeat = null;
  pickedCard = null;
  render(true);

  if (mode !== "bot" || game.viewFor().turn !== 1) return;
  const activeGame = game;
  botTimer = window.setTimeout(() => {
    if (game !== activeGame) return;
    const move = chooseBotMove(activeGame.viewFor(1));
    if (move && activeGame.move(1, move)) afterAction();
  }, 540);
}

function start(newMode) {
  window.clearTimeout(botTimer);
  mode = newMode;
  game = createGame();
  afterAction();
  window.scrollTo(0, 0);
}

function goHome() {
  window.clearTimeout(botTimer);
  leaveDialog.close();
  game = null;
  mode = null;
  render(true);
  window.scrollTo(0, 0);
}

function clickAtTable(action, button) {
  const view = game.viewFor();
  if (action === "ready" && mode === "local" && view.turn !== null) {
    readySeat = view.turn;
    render(true);
    return;
  }
  if (action === "next" && game.nextRound()) {
    afterAction();
    return;
  }
  const seat = activeSeat(view);
  if (seat === null) return;
  if (action === "pick") {
    pickedCard = button.dataset.cardId;
    render(true, pickedCard);
    return;
  }
  const move = action === "lock" ? { type: "select", cardId: pickedCard } : { type: action };
  if (game.move(seat, move)) afterAction();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || button.disabled) return;
  event.preventDefault();
  const { action } = button.dataset;
  if (action === "rules") {
    rulesDialog.showModal();
  } else if (action === "home") {
    if (game && game.viewFor().winner === null) leaveDialog.showModal();
    else goHome();
  } else if (action === "leave") {
    goHome();
  } else if (action === "bot" || action === "local") {
    start(action);
  } else if (action === "rematch") {
    start(mode);
  } else if (game) {
    clickAtTable(action, button);
  }
});

render();
