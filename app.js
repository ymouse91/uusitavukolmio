(() => {
  const DATA = {
    trianglesUrl: 'data/tavukolmiot.txt',
    wordsUrl: 'data/sallitut_sanat.txt'
  };
  const ENABLE_SERVICE_WORKER = true;

  const app = document.getElementById('app');
  const startPosition = { q: 13, r: 8 };
  const startKey = keyOf(startPosition.q, startPosition.r);
  const side = 126;
  const height = Math.sqrt(3) / 2 * side;
  const boardSize = { cols: 27, rows: 18 };
  const boardPadding = 160;
  const oppositeSide = { left: 'right', right: 'left', base: 'base' };
  const pointColors = {
    1: '#f8d8e6',
    2: '#cceeff',
    3: '#ffff99',
    4: '#b5e3b5',
    5: '#f4c97c',
    6: '#cdb5ec',
    7: '#22B8BD',
    8: '#e671b5'
  };

  function mixHex(hexColor, target = '#ffffff', amount = 0.2) {
    const base = hexColor.replace('#', '');
    const goal = target.replace('#', '');
    const parts = [];
    for (let i = 0; i < 6; i += 2) {
      const b = parseInt(base.slice(i, i + 2), 16);
      const g = parseInt(goal.slice(i, i + 2), 16);
      parts.push(Math.round(b + (g - b) * amount).toString(16).padStart(2, '0'));
    }
    return `#${parts.join('')}`;
  }

  function triangleFill(points) {
    if (!points) return '#ffffff';
    const color = pointColors[points] || '#ffffff';
    return mixHex(color, '#ffffff', points >= 3 ? 0.2 : 0.1);
  }

  const state = {
    sourceTriangles: [],
    allTriangles: [],
    wordList: new Set(),
    players: [],
    scores: [],
    hands: [],
    usedTriangleIds: new Set(),
    currentPlayer: 0,
    selectedHandIndex: null,
    board: new Map(),
    handsToPlay: 2,
    handsLeft: 2,
    playAllTriangles: false,
    handNumber: 1,
    startingPlayer: 0,
    passesInARow: 0,
    foundWords: new Set(),
    lastMove: null,
    message: '',
    centered: false,
    gameStarted: false,
    gameOver: false,
    showWords: false,
    showHelp: false,
    turnGate: null
  };

  const normalizeWord = (value) => value.toLowerCase().replace(/[\u2010-\u2015\-\s]/g, '').trim();

  async function loadText(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.text();
  }

  function parseTriangles(text) {
    return text.split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        const parts = line.split(',').map((part) => part.trim()).filter(Boolean);
        if (parts.length < 4) return null;
        const points = Number(parts[3]);
        if (!Number.isFinite(points)) return null;
        return { id: index, syllables: parts.slice(0, 3), points };
      })
      .filter(Boolean);
  }

  function parseWords(text) {
    return new Set(text.split(/\r?\n/).map(normalizeWord).filter((word) => word.length > 1));
  }

  function expandTriangles(triangles) {
    return triangles.flatMap((triangle) => [
      triangle,
      {
        ...triangle,
        id: `${triangle.id}-permuted`,
        syllables: [triangle.syllables[2], triangle.syllables[1], triangle.syllables[0]],
        permuted: true
      }
    ]);
  }

  function handOptionsForPlayerCount(playerCount) {
    if (playerCount <= 1) return [{ value: 'all', label: 'Kaikki kolmiot' }];
    if (playerCount === 2) return [{ value: '4', label: '4' }, { value: '6', label: '6' }, { value: '8', label: '8' }];
    if (playerCount === 3) return [{ value: '3', label: '3' }, { value: '6', label: '6' }];
    if (playerCount === 4) return [{ value: '4', label: '4' }];
    return [{ value: '5', label: '5' }];
  }

  function renderHandOptions(playerCount) {
    return handOptionsForPlayerCount(playerCount)
      .map((option, index) => `<option value="${option.value}" ${index === 0 ? 'selected' : ''}>${option.label}</option>`)
      .join('');
  }

  function requiredTriangleCount(playerCount, handsValue) {
    if (handsValue === 'all') return state.sourceTriangles.length;
    return 1 + playerCount * Number(handsValue) * 6;
  }

  function deckForGame(playerCount, handsValue) {
    const base = state.sourceTriangles;
    return requiredTriangleCount(playerCount, handsValue) > base.length ? expandTriangles(base) : base;
  }

  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function availableTriangles(onlyLowValue = false) {
    return state.allTriangles.filter((triangle) => {
      if (state.usedTriangleIds.has(triangle.id)) return false;
      return !onlyLowValue || triangle.points <= 2;
    });
  }

  function drawTriangle(onlyLowValue = false) {
    let candidates = availableTriangles(onlyLowValue);
    if (!candidates.length && onlyLowValue) candidates = availableTriangles(false);
    if (!candidates.length) return null;
    const triangle = candidates[Math.floor(Math.random() * candidates.length)];
    state.usedTriangleIds.add(triangle.id);
    return { id: triangle.id, syllables: [...triangle.syllables], points: triangle.points, orientation: 'up' };
  }

  function generateHand(size = 6) {
    const hand = [];
    let lowCount = 0;
    while (hand.length < size) {
      const triangle = drawTriangle(lowCount < 3);
      if (!triangle) break;
      hand.push(triangle);
      if (triangle.points <= 2) lowCount += 1;
    }
    return hand;
  }

  function rotateTriangle(triangle) {
    const [a, b, c] = triangle.syllables;
    return [
      { ...triangle, syllables: [a, b, c] },
      { ...triangle, syllables: [c, a, b] },
      { ...triangle, syllables: [b, c, a] }
    ];
  }

  function keyOf(q, r) { return `${q},${r}`; }
  function orientationOf(q, r) { return (q + r) % 2 === 0 ? 'up' : 'down'; }
  function neighborOffsets(orientation) {
    return orientation === 'up'
      ? [[-1, 0, 'left'], [1, 0, 'right'], [0, 1, 'base']]
      : [[-1, 0, 'left'], [1, 0, 'right'], [0, -1, 'base']];
  }

  function sidesFor(triangle, orientation) {
    const [a, b, c] = triangle.syllables;
    return orientation === 'up'
      ? { left: a, base: b, right: c }
      : { right: a, base: b, left: c };
  }

  function pointsFor(q, r, orientation) {
    const x = boardPadding + q * (side / 2);
    const y = boardPadding + r * height;
    return orientation === 'up'
      ? `${x},${y + height} ${x + side / 2},${y} ${x + side},${y + height}`
      : `${x},${y} ${x + side / 2},${y + height} ${x + side},${y}`;
  }

  function sideTextLayout(q, r, orientation) {
    const x = boardPadding + q * (side / 2);
    const y = boardPadding + r * height;
    const vertices = orientation === 'up'
      ? { leftCorner: { x, y: y + height }, top: { x: x + side / 2, y }, rightCorner: { x: x + side, y: y + height } }
      : { leftCorner: { x, y }, bottom: { x: x + side / 2, y: y + height }, rightCorner: { x: x + side, y } };
    const center = orientation === 'up'
      ? { x: x + side / 2, y: y + height * 2 / 3 }
      : { x: x + side / 2, y: y + height / 3 };

    const onSide = (p1, p2, angle, offset) => {
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const dx = center.x - mid.x;
      const dy = center.y - mid.y;
      const distance = Math.hypot(dx, dy) || 1;
      return {
        x: mid.x + offset * dx / distance,
        y: mid.y + offset * dy / distance,
        angle
      };
    };

    if (orientation === 'up') {
      return {
        left: onSide(vertices.top, vertices.leftCorner, 120, 10),
        right: onSide(vertices.rightCorner, vertices.top, -120, 10),
        base: onSide(vertices.leftCorner, vertices.rightCorner, 0, 12),
        points: { x: center.x, y: center.y - 2, angle: 0 }
      };
    }

    return {
      left: onSide(vertices.leftCorner, vertices.bottom, 60, 10),
      right: onSide(vertices.bottom, vertices.rightCorner, -60, 10),
      base: onSide(vertices.rightCorner, vertices.leftCorner, 180, 12),
      points: { x: center.x, y: center.y - 2, angle: 180 }
    };
  }

  function miniTriangleSideTextLayout(orientation = 'up') {
    const miniSide = 104;
    const miniHeight = Math.sqrt(3) / 2 * miniSide;
    const topY = 6;
    const baseY = topY + miniHeight;
    const vertices = orientation === 'up'
      ? { leftCorner: { x: 8, y: baseY }, top: { x: 60, y: topY }, rightCorner: { x: 112, y: baseY } }
      : { leftCorner: { x: 8, y: topY }, top: { x: 60, y: baseY }, rightCorner: { x: 112, y: topY } };
    const center = orientation === 'up'
      ? { x: 60, y: topY + miniHeight * 2 / 3 }
      : { x: 60, y: topY + miniHeight / 3 };
    const onSide = (p1, p2, angle, offset) => {
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const dx = center.x - mid.x;
      const dy = center.y - mid.y;
      const distance = Math.hypot(dx, dy) || 1;
      return { x: mid.x + offset * dx / distance, y: mid.y + offset * dy / distance, angle };
    };
    return orientation === 'up'
      ? {
        left: onSide(vertices.top, vertices.leftCorner, 120, 8),
        right: onSide(vertices.rightCorner, vertices.top, -120, 8),
        base: onSide(vertices.leftCorner, vertices.rightCorner, 0, 8),
        points: { x: center.x, y: center.y + 4, angle: 0 }
      }
      : {
        left: onSide(vertices.leftCorner, vertices.top, -120, 12),
        right: onSide(vertices.top, vertices.rightCorner, 120, 12),
        base: onSide(vertices.rightCorner, vertices.leftCorner, 180, 10),
        points: { x: center.x, y: center.y + 2, angle: 180 }
      };
  }
  function findPlacement(q, r, triangle, allowRotation = false) {
    const key = keyOf(q, r);
    if (state.board.has(key)) return null;
    const orientation = orientationOf(q, r);
    if (!allowRotation && triangle.orientation && triangle.orientation !== orientation) return null;
    let best = null;

    const rotations = allowRotation ? rotateTriangle(triangle) : [triangle];
    const candidates = allowRotation
      ? rotations.flatMap((rotated) => ['up', 'down'].map((candidateOrientation) => ({ ...rotated, orientation: candidateOrientation })))
      : rotations;
    for (const rotated of candidates) {
      if (rotated.orientation && rotated.orientation !== orientation) continue;
      const ownSides = sidesFor(rotated, orientation);
      const words = [];
      let earned = 0;
      for (const [dq, dr, ownSide] of neighborOffsets(orientation)) {
        const neighborKey = keyOf(q + dq, r + dr);
        const neighbor = state.board.get(neighborKey);
        if (!neighbor) continue;

        const neighborOrientation = orientationOf(q + dq, r + dr);
        const neighborSides = sidesFor(neighbor, neighborOrientation);
        const a = ownSides[ownSide];
        const b = neighborSides[oppositeSide[ownSide]];
        const wordMatches = [a + b, b + a]
          .map(normalizeWord)
          .filter((candidate, index, candidates) => state.wordList.has(candidate) && candidates.indexOf(candidate) === index);

        if (wordMatches.length) {
          words.push(wordMatches);
          earned += rotated.points + neighbor.points;
        }
      }
      if (words.length && (!best || earned > best.earned)) {
        best = { triangle: rotated, orientation, earned, words, key };
      }
    }
    return best;
  }

  function validMovesForCurrentPlayer() {
    const hand = state.hands[state.currentPlayer] || [];
    if (!hand.length) return [];
    const moves = [];
    for (let r = 0; r < boardSize.rows; r += 1) {
      for (let q = 0; q < boardSize.cols; q += 1) {
        for (let i = 0; i < hand.length; i += 1) {
          const placement = findPlacement(q, r, hand[i], true);
          if (placement) moves.push({ q, r, handIndex: i, placement });
        }
      }
    }
    return moves;
  }

  function maybeDealNextHand(previousTurn = null) {
    const everyoneOut = state.hands.every((hand) => hand.length === 0);
    const noMoves = validMovesForCurrentPlayer().length === 0 && state.passesInARow >= state.players.length;
    if (!everyoneOut && !noMoves) return false;

    if (state.playAllTriangles) {
      const remaining = availableTriangles(false).length;
      if (remaining > 0) {
        state.hands = [generateHand(Math.min(6, remaining))];
        state.handNumber += 1;
        state.passesInARow = 0;
        state.selectedHandIndex = null;
        state.message = remaining <= 6 ? 'Viimeinen vajaa jako alkaa.' : 'Uusi jako alkaa.';
        return true;
      }
      finishGame(noMoves ? 'Siirtoja ei enää löytynyt. Peli päättyi.' : 'Kaikki kolmiot pelattiin.');
      return true;
    }

    if (state.handsLeft > 1) {
      const needed = state.players.length * 6;
      if (availableTriangles(false).length < needed) {
        finishGame('Kolmiot loppuivat ennen uutta jakoa.');
        return true;
      }
      state.hands = state.players.map(() => generateHand());
      state.handsLeft -= 1;
      state.handNumber += 1;
      state.startingPlayer = (state.startingPlayer + 1) % state.players.length;
      state.currentPlayer = state.startingPlayer;
      state.passesInARow = 0;
      state.selectedHandIndex = null;
      state.message = state.handsLeft === 1 ? 'Viimeinen jako alkaa.' : 'Uusi jako alkaa.';
      if (state.players.length > 1 && previousTurn) {
        state.turnGate = {
          nextPlayer: state.players[state.currentPlayer],
          previousTurn
        };
      }
      return true;
    }

    finishGame(noMoves ? 'Kaikki ohittivat. Peli päättyi.' : 'Kaikki kolmiot pelattiin.');
    return true;
  }

  function startGame(form) {
    const names = Array.from(form.querySelectorAll('[data-player-name]'))
      .map((input) => input.value.trim())
      .filter(Boolean);
    if (!names.length) names.push('Pelaaja 1');

    const uniqueNames = names.filter((name, index) => names.indexOf(name) === index).slice(0, 5);
    state.players = uniqueNames;
    state.scores = uniqueNames.map(() => 0);
    const handOptions = handOptionsForPlayerCount(uniqueNames.length);
    const selectedHands = form.elements.handsToPlay.value;
    const handsValue = handOptions.some((option) => option.value === selectedHands) ? selectedHands : handOptions[0].value;
    state.playAllTriangles = handsValue === 'all';
    state.handsToPlay = state.playAllTriangles ? 0 : Number(handsValue);
    state.handsLeft = state.handsToPlay;
    state.handNumber = 1;
    state.startingPlayer = 0;
    state.allTriangles = shuffle(deckForGame(uniqueNames.length, handsValue));
    state.usedTriangleIds = new Set();
    state.foundWords = new Set();
    state.board = new Map();
    state.hands = uniqueNames.map(() => generateHand());
    const startTriangle = drawTriangle(true) || drawTriangle(false);
    state.board.set(startKey, { ...startTriangle, orientation: 'down', justPlaced: true });
    state.currentPlayer = 0;
    state.selectedHandIndex = null;
    state.passesInARow = 0;
    state.lastMove = null;
    state.turnGate = null;
    state.message = 'Valitse kädestä kolmio ja sijoita se laudalle.';
    state.centered = false;
    state.gameStarted = true;
    state.gameOver = false;
    render();
  }

  function placeAt(q, r) {
    const hand = state.hands[state.currentPlayer] || [];
    if (state.selectedHandIndex === null || !hand[state.selectedHandIndex]) {
      state.message = 'Valitse ensin kolmio kädestä.';
      render();
      return;
    }

    const placement = findPlacement(q, r, hand[state.selectedHandIndex]);
    if (!placement) {
      state.message = 'Tähän ei muodostu sallittua sanaa.';
      render();
      return;
    }

    for (const triangle of state.board.values()) triangle.justPlaced = false;
    state.board.set(placement.key, { ...placement.triangle, justPlaced: true });
    state.hands[state.currentPlayer].splice(state.selectedHandIndex, 1);
    state.scores[state.currentPlayer] += placement.earned;
    placement.words.flat().forEach((word) => state.foundWords.add(word));
    state.lastMove = {
      player: state.players[state.currentPlayer],
      words: placement.words,
      earned: placement.earned,
      total: state.scores[state.currentPlayer],
      key: placement.key
    };
    state.passesInARow = 0;
    state.selectedHandIndex = null;

    if (!maybeDealNextHand({
      player: state.lastMove.player,
      words: state.lastMove.words,
      earned: state.lastMove.earned
    })) {
      advanceTurn({
        player: state.lastMove.player,
        words: state.lastMove.words,
        earned: state.lastMove.earned
      });
    }
    render();
  }

  function nextPlayer() {
    if (!state.players.length) return;
    state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
  }

  function advanceTurn(previousTurn) {
    nextPlayer();
    if (state.players.length < 2) return;
    state.turnGate = {
      nextPlayer: state.players[state.currentPlayer],
      previousTurn
    };
  }

  function continueTurn() {
    state.turnGate = null;
    state.message = 'Valitse kädestä kolmio ja sijoita se laudalle.';
    render();
  }

  function passTurn() {
    const previousPlayer = state.players[state.currentPlayer];
    state.selectedHandIndex = null;
    state.passesInARow += 1;
    state.lastMove = {
      player: previousPlayer,
      words: [],
      earned: 0,
      total: state.scores[state.currentPlayer],
      key: null,
      passed: true
    };
    state.message = `${previousPlayer} ohitti vuoron.`;
    if (!maybeDealNextHand({
      player: previousPlayer,
      words: [],
      earned: 0,
      passed: true
    })) {
      advanceTurn({
        player: previousPlayer,
        words: [],
        earned: 0,
        passed: true
      });
    }
    render();
  }

  function finishGame(message = 'Peli päättyi.') {
    state.message = message;
    state.gameOver = true;
    state.gameStarted = false;
    state.turnGate = null;
  }

  function resetGame() {
    state.players = [];
    state.scores = [];
    state.hands = [];
    state.board = new Map();
    state.usedTriangleIds = new Set();
    state.currentPlayer = 0;
    state.selectedHandIndex = null;
    state.gameStarted = false;
    state.gameOver = false;
    state.showWords = false;
    state.showHelp = false;
    state.turnGate = null;
    state.message = '';
    render();
  }

  function renderStart() {
    app.className = 'app-shell start-view';
    app.innerHTML = `
      <form class="start-panel" id="startForm">
        <div class="brand-row">
          <div class="brand-mark" aria-hidden="true"></div>
          <div>
            <h1>Tavukolmio</h1>
            <p>Versio 2.0.3</p>
          </div>
        </div>
        <div class="setup-grid">
          <section>
            <h2>Pelaajat</h2>
            <div id="nameFields">
              ${[1, 2].map((n) => `<div class="field-row"><input data-player-name autocomplete="off" placeholder="Pelaaja ${n}"></div>`).join('')}
            </div>
            <div class="action-row">
              <button type="button" class="secondary" id="addPlayerBtn">Lisää pelaaja</button>
              <button type="button" class="secondary" id="removePlayerBtn">Poista pelaaja</button>
            </div>
          </section>
          <section>
            <h2>Asetukset</h2>
            <label class="option-row">Jakoja
              <select name="handsToPlay">
                ${renderHandOptions(2)}
              </select>
            </label>
            <div class="rules-box">
              <ul>
                <li>Jokaiselle jaetaan kuusi kolmiota.</li>
                <li>Sijoitus hyväksytään, kun yhteinen sivu muodostaa sanan jompaankumpaan suuntaan.</li>
                <li>Pisteet ovat sijoitetun kolmion ja naapurin pisteiden summa.</li>
              </ul>
            </div>
          </section>
        </div>
        <div class="action-row" style="justify-content:flex-end;margin-top:22px">
          <button type="submit" class="primary">Aloita peli</button>
        </div>
      </form>
    `;

    const form = document.getElementById('startForm');
    const nameFields = document.getElementById('nameFields');
    const handsSelect = form.elements.handsToPlay;
    const updateHandOptions = () => {
      const currentValue = handsSelect.value;
      const options = handOptionsForPlayerCount(nameFields.children.length);
      handsSelect.innerHTML = options.map((option) => `<option value="${option.value}">${option.label}</option>`).join('');
      handsSelect.value = options.some((option) => option.value === currentValue) ? currentValue : options[0].value;
    };
    document.getElementById('addPlayerBtn').addEventListener('click', () => {
      if (nameFields.children.length >= 5) return;
      const n = nameFields.children.length + 1;
      nameFields.insertAdjacentHTML('beforeend', `<div class="field-row"><input data-player-name autocomplete="off" placeholder="Pelaaja ${n}"></div>`);
      updateHandOptions();
      nameFields.lastElementChild.querySelector('input').focus();
    });
    document.getElementById('removePlayerBtn').addEventListener('click', () => {
      if (nameFields.children.length > 1) {
        nameFields.lastElementChild.remove();
        updateHandOptions();
      }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      startGame(form);
    });
  }

  function renderGame() {
    const previousBoardWrap = document.getElementById('boardWrap');
    const previousScroll = previousBoardWrap ? { left: previousBoardWrap.scrollLeft, top: previousBoardWrap.scrollTop } : null;
    app.className = 'app-shell game-view';
    app.innerHTML = `
      <header class="top-bar">
        <div class="brand-row" style="margin:0"><div class="brand-mark-small" aria-hidden="true"></div><strong>Tavukolmio</strong></div>
        <div class="score-strip">${state.players.map((name, index) => `<div class="score-pill ${index === state.currentPlayer ? 'active' : ''}"><span>${escapeHtml(name)}</span>${state.scores[index]}</div>`).join('')}</div>
        <div class="action-row">
          <button type="button" class="secondary" id="helpBtn">Ohje</button>
          <button type="button" class="danger" id="endBtn">Lopeta</button>
        </div>
      </header>
      <section class="board-wrap" id="boardWrap">
        ${state.message ? `<div class="toast">${escapeHtml(state.message)}</div>` : ''}
        ${renderBoard()}
      </section>
      <footer class="hand-bar">
        <div class="turn-panel">
          <div class="turn-name">${escapeHtml(state.players[state.currentPlayer])}</div>
          <div class="turn-meta">${renderTurnMeta()}</div>
        </div>
        <div class="hand-list">${state.turnGate ? renderHiddenHand() : renderHand()}</div>
        <div class="action-row">
<button type="button" id="passBtn">Ohita</button>
        </div>
      </footer>
      ${state.showHelp ? renderHelpModal() : ''}
      ${state.turnGate ? renderTurnGate() : ''}
    `;

    document.getElementById('endBtn').addEventListener('click', () => { finishGame('Peli lopetettiin.'); render(); });
    document.getElementById('helpBtn').addEventListener('click', () => { state.showHelp = true; render(); });
    document.getElementById('passBtn').addEventListener('click', passTurn);
    document.querySelectorAll('[data-hand-index]').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.handIndex);
        if (state.selectedHandIndex === index) {
          const hand = state.hands[state.currentPlayer];
          const current = hand[index];
          const nextOrientation = current.orientation === 'down' ? 'up' : 'down';
          hand[index] = { ...rotateTriangle(current)[1], orientation: nextOrientation };
          state.message = 'Kolmio pyöritetty. Napauta uudelleen, jos haluat seuraavan asennon.';
        } else {
          state.selectedHandIndex = index;
          state.message = 'Valitse laudalta paikka tai napauta kolmiota uudelleen pyörittääksesi sitä.';
        }
        render();
      });
    });
    document.querySelectorAll('[data-cell]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const [q, r] = cell.dataset.cell.split(',').map(Number);
        placeAt(q, r);
      });
    });
    document.querySelectorAll('[data-close-modal]').forEach((button) => {
      button.addEventListener('click', () => { state.showHelp = false; render(); });
    });
    document.getElementById('continueTurnBtn')?.addEventListener('click', continueTurn);

    const boardWrap = document.getElementById('boardWrap');
    if (previousScroll && boardWrap) {
      boardWrap.scrollLeft = previousScroll.left;
      boardWrap.scrollTop = previousScroll.top;
    } else {
      centerBoardOnce();
    }
  }

  function renderBoard() {
    const width = boardPadding * 2 + boardSize.cols * (side / 2) + side;
    const svgHeight = boardPadding * 2 + boardSize.rows * height + height;
    const backgroundCells = [];
    const foregroundCells = [];

    for (let r = 0; r < boardSize.rows; r += 1) {
      for (let q = 0; q < boardSize.cols; q += 1) {
        const key = keyOf(q, r);
        const triangle = state.board.get(key);
        const orientation = orientationOf(q, r);
        const classes = ['cell'];
        if (triangle) classes.push('occupied'); else classes.push('empty');
        if (triangle?.justPlaced) classes.push('just-placed');
        if (state.lastMove?.key === key) classes.push('match');
        const labels = triangle ? renderTriangleLabels(q, r, orientation, triangle) : '';
        const cell = `<g class="${classes.join(' ')}" data-cell="${key}"><polygon points="${pointsFor(q, r, orientation)}" ${triangle ? `style="fill:${triangleFill(triangle.points)}"` : ""}></polygon>${labels}</g>`;
        if (triangle) foregroundCells.push(cell); else backgroundCells.push(cell);
      }
    }

    return `<svg class="board-svg" width="${width}" height="${svgHeight}" viewBox="0 0 ${width} ${svgHeight}" role="img" aria-label="Tavukolmio pelilauta">${backgroundCells.join('')}${foregroundCells.join('')}</svg>`;
  }
  function renderTriangleLabels(q, r, orientation, triangle) {
    const positions = sideTextLayout(q, r, orientation);
    const sideLabels = sidesFor(triangle, orientation);
    return ['left', 'right', 'base'].map((sideName) => {
      const pos = positions[sideName];
      return `<text class="tri-text tri-side-text" x="${pos.x}" y="${pos.y}" text-anchor="middle" font-size="18" transform="rotate(${pos.angle} ${pos.x} ${pos.y})">${escapeHtml(sideLabels[sideName].toUpperCase())}</text>`;
    }).join('') +
      `<text class="tri-points" x="${positions.points.x}" y="${positions.points.y}" text-anchor="middle" font-size="26" transform="rotate(${positions.points.angle} ${positions.points.x} ${positions.points.y})">${triangle.points}</text>`;
  }
  function renderHand() {
    const hand = state.hands[state.currentPlayer] || [];
    if (!hand.length) return '<p>Ei kolmioita kädessä.</p>';
    return hand.map((triangle, index) => `
      <button type="button" class="hand-card ${state.selectedHandIndex === index ? 'selected' : ''}" data-hand-index="${index}" aria-label="${triangle.syllables.join(', ')}, ${triangle.points} pistettä">
        <svg viewBox="0 0 120 104" aria-hidden="true">
          ${renderMiniTriangle(triangle)}
        </svg>
      </button>`).join('');
  }

  function renderTurnMeta() {
    if (!state.lastMove) return handLabel();
    if (state.lastMove.passed) return `Edellinen: ${escapeHtml(state.lastMove.player)}<br>ohitti vuoron`;
    const words = formatWords(state.lastMove.words);
    return `Edellinen: ${escapeHtml(state.lastMove.player)}<br>+${state.lastMove.earned} pistettä<br>${words}`;
  }

  function handLabel() {
    return state.playAllTriangles ? `Jako ${state.handNumber}` : `Jako ${state.handNumber}/${state.handsToPlay}`;
  }

  function formatWords(words) {
    return words
      .map((word) => {
        const group = Array.isArray(word) ? word : [word];
        return group.map((part) => escapeHtml(part.toLocaleUpperCase('fi-FI'))).join('/');
      })
      .join(', ');
  }

  function renderHiddenHand() {
    return '<div class="hand-hidden">Seuraavan pelaajan kolmiot ovat piilossa.</div>';
  }

  function renderTurnGate() {
    const previous = state.turnGate.previousTurn;
    const words = previous.words?.length ? formatWords(previous.words) : 'ei muodostettua sanaa';
    const summary = previous.passed
      ? `${escapeHtml(previous.player)} ohitti vuoron.`
      : `${escapeHtml(previous.player)} muodosti sanan ${words}.`;
    return `
      <div class="modal-backdrop turn-gate">
        <section class="modal turn-dialog" role="dialog" aria-modal="true" aria-labelledby="turnGateTitle">
          <div class="turn-summary">
            <div>${summary}</div>
            <strong>${previous.earned} pistettä</strong>
          </div>
          <h2 id="turnGateTitle">Seuraavana vuorossa: ${escapeHtml(state.turnGate.nextPlayer)}</h2>
          <button type="button" class="primary" id="continueTurnBtn">Aloita vuoro</button>
        </section>
      </div>
    `;
  }

  function renderMiniTriangle(triangle) {
    const orientation = triangle.orientation || 'up';
    const positions = miniTriangleSideTextLayout(orientation);
    const path = orientation === 'up'
      ? 'M60 6 112 96.06664199358161H8Z'
      : 'M8 6H112L60 96.06664199358161Z';
    const sideLabels = sidesFor(triangle, orientation);
    return `
      <path d="${path}" fill="${triangleFill(triangle.points)}" stroke="#3d3427" stroke-width="3"/>
      ${['left', 'right', 'base'].map((sideName) => {
        const pos = positions[sideName];
        return `<text class="mini-side-text" x="${pos.x}" y="${pos.y}" text-anchor="middle" font-size="13" font-weight="900" transform="rotate(${pos.angle} ${pos.x} ${pos.y})">${escapeHtml(sideLabels[sideName].toUpperCase())}</text>`;
      }).join('')}
      <text class="mini-points" x="${positions.points.x}" y="${positions.points.y}" text-anchor="middle" font-size="22" font-weight="900" transform="rotate(${positions.points.angle} ${positions.points.x} ${positions.points.y})">${triangle.points}</text>
    `;
  }

  function renderEnd() {
    const ranking = state.players.map((name, index) => ({ name, score: state.scores[index] })).sort((a, b) => b.score - a.score);
    app.className = 'app-shell end-view';
    app.innerHTML = `
      <section class="end-panel">
        <div class="brand-row"><div class="brand-mark" aria-hidden="true"></div><div><h1>Peli päättyi</h1><p>${escapeHtml(state.message)}</p></div></div>
        <h2>Tulokset</h2>
        <div class="score-strip" style="margin-bottom:18px">${ranking.map((row) => `<div class="score-pill"><span>${escapeHtml(row.name)}</span>${row.score}</div>`).join('')}</div>
        <p>Löydettyjä sanoja: ${state.foundWords.size}</p>
        <div class="action-row">
          <button type="button" class="secondary" id="wordsBtn">Näytä sanat</button>
          <button type="button" class="primary" id="newGameBtn">Uusi peli</button>
        </div>
      </section>
      ${state.showWords ? renderWordsModal() : ''}
    `;
    document.getElementById('newGameBtn').addEventListener('click', resetGame);
    document.getElementById('wordsBtn').addEventListener('click', () => { state.showWords = true; render(); });
    document.querySelectorAll('[data-close-modal]').forEach((button) => {
      button.addEventListener('click', () => { state.showWords = false; render(); });
    });
  }

  function renderWordsModal() {
    const words = [...state.foundWords].sort();
    return `<div class="modal-backdrop"><section class="modal"><h2>Löydetyt sanat</h2><div class="word-list">${words.length ? words.map((word) => `<span class="word-chip">${escapeHtml(word)}</span>`).join('') : '<p>Sanoja ei vielä löytynyt.</p>'}</div><button type="button" data-close-modal>OK</button></section></div>`;
  }

  function renderHelpModal() {
    return `<div class="modal-backdrop"><section class="modal help-panel"><h2>Ohje</h2><p>Aseta kolmio toisen kolmion viereen. Yhteisten sivujen tavut luetaan molempiin suuntiin, ja jos toinen muodostaa sanalistassa olevan sanan, siirto hyväksytään.</p><p>Valitse kolmio paletista. Napauta valittua kolmiota uudelleen, jos haluat pyörittää sen seuraavaan asentoon ennen sijoittamista.</p><button type="button" data-close-modal>OK</button></section></div>`;
  }

  function centerBoardOnce() {
    if (state.centered) return;
    const boardWrap = document.getElementById('boardWrap');
    if (!boardWrap) return;
    const x = boardPadding + startPosition.q * (side / 2);
    const y = boardPadding + startPosition.r * height;
    boardWrap.scrollLeft = x - boardWrap.clientWidth / 2 + side / 2;
    boardWrap.scrollTop = y - boardWrap.clientHeight / 2 + height / 2;
    state.centered = true;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
  }

  async function resetDevelopmentCaches() {
    if (ENABLE_SERVICE_WORKER) return;
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith('uusitavukolmio-')).map((key) => caches.delete(key)));
      }
    } catch (_) {
      // Kehitystilassa cache-puhdistus ei saa estaa pelin kaynnistymista.
    }
  }

  function render() {
    if (state.gameOver) renderEnd();
    else if (state.gameStarted) renderGame();
    else renderStart();
  }

  async function init() {
    try {
      const [trianglesText, wordsText] = await Promise.all([loadText(DATA.trianglesUrl), loadText(DATA.wordsUrl)]);
      state.sourceTriangles = parseTriangles(trianglesText);
      state.allTriangles = state.sourceTriangles;
      state.wordList = parseWords(wordsText);
      if (!state.allTriangles.length) throw new Error('Kolmiotiedosto on tyhjä tai väärässä muodossa.');
      if (!state.wordList.size) throw new Error('Sanalista on tyhjä tai väärässä muodossa.');
      render();
      await resetDevelopmentCaches();
      if (ENABLE_SERVICE_WORKER && 'serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('service-worker.js').catch(() => {});
      }
    } catch (error) {
      app.className = 'app-shell loading-view';
      app.innerHTML = `<section class="start-panel"><h1>Tavukolmio</h1><p>Datan lataus epäonnistui: ${escapeHtml(error.message)}</p><p>Käynnistä peli paikallisella palvelimella, jotta selaimen fetch-lataus toimii.</p></section>`;
    }
  }

  init();
})();























