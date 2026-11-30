/* ==========================================================
   PLAYZONE — script.js
   Каталог, поиск, категории, рекорды (LocalStorage), звук
   и 8 игр: Snake, 2048, Tic Tac Toe, Memory, RPS,
   Reaction Test, Clicker, Guess the Number
   ========================================================== */
'use strict';

(() => {

/* ============================================================
   Утилиты
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const rand = (n) => Math.floor(Math.random() * n);
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const fmtNum = (n) => {
  n = Math.floor(n);
  if (n < 1000) return String(n);
  const u = ['K', 'M', 'B', 'T', 'Qa'];
  let v = n, i = -1;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : String(Math.floor(v))) + u[i];
};
const fmtTime = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const bump = (el) => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };

const LS = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* хранилище недоступно */ } }
};

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function makeOverlay(parent) {
  const el = document.createElement('div');
  el.className = 'overlay';
  parent.appendChild(el);
  return {
    el,
    show(html) { el.innerHTML = html; el.classList.add('show'); },
    hide() { el.classList.remove('show'); }
  };
}

/* ============================================================
   Рекорды
   ============================================================ */
const Records = {
  data: (() => {
    const raw = LS.get('playzone:records', {});
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  })(),
  key(id, sub) { return sub ? id + ':' + sub : id; },
  get(id, sub = '') {
    const v = this.data[this.key(id, sub)];
    return typeof v === 'number' ? v : null;
  },
  submit(game, score, sub = '') {
    const k = this.key(game.id, sub);
    const cur = this.data[k];
    const better = typeof cur !== 'number' || (game.lower ? score < cur : score > cur);
    if (!better || !(score > 0)) return false;
    this.data[k] = score;
    LS.set('playzone:records', this.data);
    return true;
  },
  count() { return Object.keys(this.data).length; },
  clear() { this.data = {}; LS.set('playzone:records', this.data); }
};

/* ============================================================
   Звук (Web Audio API, без файлов)
   ============================================================ */
const Sound = {
  ctx: null,
  muted: LS.get('playzone:muted', false) === true,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(freq, dur = 0.1, type = 'sine', vol = 0.1, delay = 0, slideTo) {
    const c = this.ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.03);
  },
  play(name) {
    if (this.muted) return;
    const f = this.fx[name];
    if (f) { try { f.call(this); } catch (e) { /* ignore */ } }
  },
  toggle() {
    this.muted = !this.muted;
    LS.set('playzone:muted', this.muted);
    if (!this.muted) { this.play('click'); }
    syncSound();
  },
  fx: {
    click() { this.tone(560, 0.05, 'square', 0.05); },
    move() { this.tone(260, 0.04, 'triangle', 0.06); },
    eat() { this.tone(520, 0.07, 'square', 0.07); this.tone(780, 0.09, 'square', 0.07, 0.06); },
    merge() { this.tone(420, 0.08, 'triangle', 0.1); this.tone(630, 0.1, 'triangle', 0.1, 0.05); },
    flip() { this.tone(380, 0.07, 'sine', 0.12); },
    match() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.12, i * 0.07)); },
    miss() { this.tone(200, 0.2, 'sawtooth', 0.05, 0, 120); },
    win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'square', 0.07, i * 0.1)); },
    lose() { [330, 262, 196].forEach((f, i) => this.tone(f, 0.2, 'sawtooth', 0.06, i * 0.14)); },
    draw() { this.tone(330, 0.12, 'triangle', 0.1); this.tone(330, 0.12, 'triangle', 0.1, 0.14); },
    go() { this.tone(880, 0.18, 'square', 0.08); },
    error() { this.tone(160, 0.25, 'sawtooth', 0.07, 0, 90); },
    record() { [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.12, i * 0.08)); },
    buy() { this.tone(600, 0.07, 'square', 0.07); this.tone(900, 0.1, 'square', 0.07, 0.07); },
    tap() { this.tone(650 + rand(250), 0.04, 'sine', 0.08); },
    x() { this.tone(480, 0.09, 'square', 0.07); },
    o() { this.tone(360, 0.09, 'triangle', 0.1); },
    tick() { this.tone(900, 0.04, 'square', 0.05); }
  }
};

function syncSound() {
  ['#soundBtn', '#gwSound'].forEach((sel) => {
    const b = $(sel);
    if (!b) return;
    b.textContent = Sound.muted ? '🔇' : '🔊';
    b.setAttribute('aria-pressed', String(Sound.muted));
    b.title = Sound.muted ? 'Звук выключен — нажми, чтобы включить' : 'Звук включён — нажми, чтобы выключить';
  });
}

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ============================================================
   ИГРА 1 — SNAKE
   ============================================================ */
function snakeGame(root, ctx) {
  const N = 20, S = 20;
  root.innerHTML = `
    <div class="snake">
      <div class="canvas-box"><canvas width="${N * S}" height="${N * S}" aria-label="Игровое поле Snake"></canvas></div>
      <div class="dpad" aria-label="Управление">
        <button class="dp up" data-d="up" aria-label="Вверх">▲</button>
        <button class="dp left" data-d="left" aria-label="Влево">◀</button>
        <button class="dp pause" data-d="pause" aria-label="Пауза">❚❚</button>
        <button class="dp right" data-d="right" aria-label="Вправо">▶</button>
        <button class="dp down" data-d="down" aria-label="Вниз">▼</button>
      </div>
    </div>`;
  const box = $('.canvas-box', root);
  const cv = $('canvas', root);
  const g2 = cv.getContext('2d');
  const ov = makeOverlay(box);
  const PINK = [236, 72, 153], PURP = [139, 92, 246];
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  let snake, dir, queue, food, score, speed, state;
  let acc = 0, last = null, raf = 0;

  function placeFood() {
    const free = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
    }
    if (!free.length) { food = null; return false; }
    food = free[rand(free.length)];
    return true;
  }

  function reset() {
    const c = N >> 1;
    snake = [{ x: c, y: c }, { x: c - 1, y: c }, { x: c - 2, y: c }];
    dir = { x: 1, y: 0 };
    queue = [];
    score = 0; speed = 135; state = 'idle'; acc = 0; last = null;
    placeFood();
    ctx.setScore(0);
    ov.show(`<h3>🐍 Snake</h3><p>Стрелки / WASD или свайп. Пробел — пауза.</p><button class="btn primary" data-act="go">▶ Старт</button>`);
  }

  function begin() {
    if (state === 'dead') reset();
    state = 'run'; acc = 0; last = null;
    ov.hide();
  }

  function togglePause() {
    if (state === 'run') {
      state = 'pause';
      ov.show(`<h3>⏸ Пауза</h3><button class="btn primary" data-act="go">▶ Продолжить</button>`);
    } else if (state === 'pause' || state === 'idle') {
      begin();
    }
  }

  function die(win) {
    state = 'dead';
    ctx.sfx(win ? 'win' : 'lose');
    box.classList.remove('shake'); void box.offsetWidth;
    if (!win) box.classList.add('shake');
    ov.show(`<h3>${win ? '🏆 Победа!' : 'Игра окончена'}</h3><p>Счёт: <b>${score}</b></p><button class="btn primary" data-act="go">↻ Играть снова</button>`);
  }

  function step() {
    if (queue.length) dir = queue.shift();
    const h = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    const eat = !!food && h.x === food.x && h.y === food.y;
    const body = eat ? snake : snake.slice(0, -1);
    if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || body.some((s) => s.x === h.x && s.y === h.y)) { die(false); return; }
    snake.unshift(h);
    if (eat) {
      score++;
      ctx.setScore(score);
      ctx.sfx('eat');
      speed = Math.max(55, 135 - score * 3);
      if (!placeFood()) die(true);
    } else {
      snake.pop();
    }
  }

  function turn(dx, dy) {
    if (state === 'dead') return;
    if (state === 'pause' || state === 'idle') begin();
    const base = queue.length ? queue[queue.length - 1] : dir;
    if ((dx === base.x && dy === base.y) || (dx === -base.x && dy === -base.y)) return;
    if (queue.length < 2) { queue.push({ x: dx, y: dy }); ctx.sfx('move'); }
  }

  function draw(t) {
    g2.shadowBlur = 0;
    g2.fillStyle = '#0b0b1a';
    g2.fillRect(0, 0, cv.width, cv.height);
    g2.strokeStyle = 'rgba(168,85,247,0.08)';
    g2.lineWidth = 1;
    g2.beginPath();
    for (let i = 1; i < N; i++) {
      g2.moveTo(i * S + 0.5, 0); g2.lineTo(i * S + 0.5, cv.height);
      g2.moveTo(0, i * S + 0.5); g2.lineTo(cv.width, i * S + 0.5);
    }
    g2.stroke();
    if (food) {
      const p = 0.9 + Math.sin(t / 170) * 0.14;
      g2.shadowColor = '#38bdf8'; g2.shadowBlur = 20; g2.fillStyle = '#38bdf8';
      g2.beginPath();
      g2.arc(food.x * S + S / 2, food.y * S + S / 2, S * 0.36 * p, 0, Math.PI * 2);
      g2.fill();
    }
    const len = snake.length;
    for (let i = len - 1; i >= 0; i--) {
      const s = snake[i];
      const col = mix(PINK, PURP, i / Math.max(1, len - 1));
      const rgb = `rgb(${col[0]},${col[1]},${col[2]})`;
      g2.shadowColor = rgb; g2.shadowBlur = i === 0 ? 16 : 9; g2.fillStyle = rgb;
      rr(g2, s.x * S + 1.5, s.y * S + 1.5, S - 3, S - 3, 6);
      g2.fill();
    }
    g2.shadowBlur = 0;
    const hd = snake[0], cx = hd.x * S + S / 2, cy = hd.y * S + S / 2;
    g2.fillStyle = '#fff';
    [-1, 1].forEach((k) => {
      g2.beginPath();
      g2.arc(cx + dir.x * 3 + -dir.y * 4 * k, cy + dir.y * 3 + dir.x * 4 * k, 2.2, 0, Math.PI * 2);
      g2.fill();
    });
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (last === null) last = t;
    const dt = Math.min(100, t - last);
    last = t;
    if (state === 'run') {
      acc += dt;
      while (acc >= speed && state === 'run') { acc -= speed; step(); }
    }
    draw(t);
  }

  /* управление */
  ctx.listen(document, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const map = {
      ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
      ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
      ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
      ArrowRight: [1, 0], d: [1, 0], D: [1, 0]
    };
    if (map[k]) { e.preventDefault(); turn(map[k][0], map[k][1]); return; }
    if (k === ' ' || k === 'p' || k === 'P' || k === 'Enter') {
      e.preventDefault();
      if (state === 'dead') begin(); else togglePause();
    }
  });
  let sx = 0, sy = 0, sid = null;
  ctx.listen(box, 'pointerdown', (e) => { sx = e.clientX; sy = e.clientY; sid = e.pointerId; });
  ctx.listen(box, 'pointermove', (e) => {
    if (sid !== e.pointerId) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0); else turn(0, dy > 0 ? 1 : -1);
    sx = e.clientX; sy = e.clientY;
  });
  const endSwipe = () => { sid = null; };
  ctx.listen(box, 'pointerup', endSwipe);
  ctx.listen(box, 'pointercancel', endSwipe);
  ctx.listen(box, 'click', (e) => { if (e.target.closest('[data-act="go"]')) begin(); });
  ctx.listen($('.dpad', root), 'pointerdown', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    e.preventDefault();
    const d = b.dataset.d;
    if (d === 'up') turn(0, -1);
    else if (d === 'down') turn(0, 1);
    else if (d === 'left') turn(-1, 0);
    else if (d === 'right') turn(1, 0);
    else if (state === 'dead') begin(); else togglePause();
  });
  ctx.listen(document, 'visibilitychange', () => { if (document.hidden && state === 'run') togglePause(); });

  reset();
  raf = requestAnimationFrame(frame);
  ctx.onDestroy(() => cancelAnimationFrame(raf));
}

/* ============================================================
   ИГРА 2 — 2048
   ============================================================ */
function game2048(root, ctx) {
  root.innerHTML = `
    <div class="g2048">
      <div class="board2048">
        <div class="b-in">
          <div class="grid-bg">${'<i></i>'.repeat(16)}</div>
          <div class="tiles"></div>
        </div>
      </div>
    </div>`;
  const board = $('.board2048', root);
  const layer = $('.tiles', root);
  const ov = makeOverlay(board);
  let grid, tiles, score, over, won;

  function paint(t) {
    t.el.dataset.v = t.v > 2048 ? 'max' : String(t.v);
    t.el.style.setProperty('--r', t.r);
    t.el.style.setProperty('--c', t.c);
    t.label.textContent = t.v;
  }
  function newTile(v, r, c, cls) {
    const el = document.createElement('div');
    el.className = 'tile ' + (cls || '');
    const label = document.createElement('span');
    el.appendChild(label);
    const t = { v, r, c, el, label, merged: false };
    paint(t);
    layer.appendChild(el);
    tiles.push(t);
    grid[r][c] = t;
    return t;
  }
  function spawn() {
    const empty = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!grid[r][c]) empty.push([r, c]);
    if (!empty.length) return false;
    const [r, c] = empty[rand(empty.length)];
    newTile(Math.random() < 0.9 ? 2 : 4, r, c, 'new');
    return true;
  }
  function canMove() {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!grid[r][c]) return true;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const v = grid[r][c].v;
      if (c < 3 && grid[r][c + 1].v === v) return true;
      if (r < 3 && grid[r + 1][c].v === v) return true;
    }
    return false;
  }
  function reset() {
    layer.innerHTML = '';
    grid = Array.from({ length: 4 }, () => Array(4).fill(null));
    tiles = []; score = 0; over = false; won = false;
    ov.hide();
    spawn(); spawn();
    ctx.setScore(0);
  }

  function move(dr, dc) {
    if (over) return;
    const rs = [0, 1, 2, 3], cs = [0, 1, 2, 3];
    if (dr === 1) rs.reverse();
    if (dc === 1) cs.reverse();
    tiles.forEach((t) => { t.merged = false; });
    let moved = false, gained = 0;
    const dying = [];
    for (const r of rs) for (const c of cs) {
      const t = grid[r][c];
      if (!t) continue;
      let nr = r, nc = c, target = null;
      for (;;) {
        const pr = nr + dr, pc = nc + dc;
        if (pr < 0 || pr > 3 || pc < 0 || pc > 3) break;
        const o = grid[pr][pc];
        if (!o) { nr = pr; nc = pc; continue; }
        if (o.v === t.v && !o.merged) target = o;
        break;
      }
      if (target) {
        grid[r][c] = null;
        t.r = target.r; t.c = target.c;
        target.v *= 2; target.merged = true;
        gained += target.v;
        dying.push(t);
        moved = true;
      } else if (nr !== r || nc !== c) {
        grid[r][c] = null; grid[nr][nc] = t;
        t.r = nr; t.c = nc;
        moved = true;
      }
    }
    if (!moved) return;
    tiles.forEach(paint);
    dying.forEach((t) => t.el.classList.add('dying'));
    tiles = tiles.filter((t) => !dying.includes(t));
    setTimeout(() => dying.forEach((t) => t.el.remove()), 150);
    tiles.forEach((t) => {
      if (t.merged) { t.el.classList.remove('merge'); void t.el.offsetWidth; t.el.classList.add('merge'); }
    });
    if (gained) { score += gained; ctx.setScore(score); ctx.sfx('merge'); } else { ctx.sfx('move'); }
    spawn();
    if (!won && tiles.some((t) => t.v >= 2048)) {
      won = true; ctx.sfx('win'); toast('🎉 Ты собрал 2048! Играй дальше ради рекорда');
    }
    if (!canMove()) {
      over = true;
      ctx.sfx('lose');
      setTimeout(() => {
        ov.show(`<h3>Игра окончена</h3><p>Счёт: <b>${score}</b></p><button class="btn primary" data-act="again">↻ Новая игра</button>`);
      }, 350);
    }
  }

  ctx.listen(document, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const map = {
      ArrowLeft: [0, -1], a: [0, -1], A: [0, -1],
      ArrowRight: [0, 1], d: [0, 1], D: [0, 1],
      ArrowUp: [-1, 0], w: [-1, 0], W: [-1, 0],
      ArrowDown: [1, 0], s: [1, 0], S: [1, 0]
    };
    if (map[e.key]) { e.preventDefault(); move(map[e.key][0], map[e.key][1]); }
  });
  let sx = 0, sy = 0, sid = null;
  ctx.listen(board, 'pointerdown', (e) => { sx = e.clientX; sy = e.clientY; sid = e.pointerId; });
  ctx.listen(board, 'pointerup', (e) => {
    if (sid !== e.pointerId) return;
    sid = null;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) move(0, dx > 0 ? 1 : -1); else move(dy > 0 ? 1 : -1, 0);
  });
  ctx.listen(board, 'pointercancel', () => { sid = null; });
  ctx.listen(board, 'click', (e) => { if (e.target.closest('[data-act="again"]')) reset(); });

  reset();
}

/* ============================================================
   ИГРА 3 — TIC TAC TOE
   ============================================================ */
function tttGame(root, ctx) {
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const DIFF = { easy: { mult: 1, rnd: 0.7 }, mid: { mult: 2, rnd: 0.25 }, hard: { mult: 3, rnd: 0 } };
  const winnerOf = (b) => {
    for (const l of LINES) { if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { who: b[l[0]], line: l }; }
    return null;
  };
  const minimax = (b, turn, depth) => {
    const w = winnerOf(b);
    if (w) return w.who === 'O' ? 10 - depth : depth - 10;
    if (b.every(Boolean)) return 0;
    let best = turn === 'O' ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      const s = minimax(b, turn === 'O' ? 'X' : 'O', depth + 1);
      b[i] = null;
      best = turn === 'O' ? Math.max(best, s) : Math.min(best, s);
    }
    return best;
  };
  const bestMove = (b) => {
    let bs = -Infinity, mv = [];
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = 'O';
      const s = minimax(b, 'X', 1);
      b[i] = null;
      if (s > bs) { bs = s; mv = [i]; } else if (s === bs) mv.push(i);
    }
    return mv[rand(mv.length)];
  };

  root.innerHTML = `
    <div class="ttt">
      <div class="seg" data-g="mode">
        <button data-v="ai" class="on">🤖 Против ИИ</button>
        <button data-v="pvp">👥 Вдвоём</button>
      </div>
      <div class="seg" data-g="diff">
        <button data-v="easy">Легко</button>
        <button data-v="mid" class="on">Средне</button>
        <button data-v="hard">Невозможно</button>
      </div>
      <div class="ttt-status" aria-live="polite"></div>
      <div class="ttt-board">
        ${Array.from({ length: 9 }, (_, i) => `<button class="tcell" data-i="${i}" aria-label="Клетка ${i + 1}"></button>`).join('')}
      </div>
      <div class="ttt-score">
        <div><span data-k="xl">Ты (X)</span><b data-k="x">0</b></div>
        <div><span>Ничьи</span><b data-k="d">0</b></div>
        <div><span data-k="ol">ИИ (O)</span><b data-k="o">0</b></div>
      </div>
      <button class="btn next" hidden>Следующий раунд →</button>
    </div>`;
  const statusEl = $('.ttt-status', root);
  const cells = $$('.tcell', root);
  const nextBtn = $('.next', root);
  const diffSeg = $('[data-g="diff"]', root);
  const sc = { x: $('[data-k="x"]', root), d: $('[data-k="d"]', root), o: $('[data-k="o"]', root) };

  let mode = 'ai', diff = 'mid', board, turn, locked, finished, total, st, starter = 'X';

  function renderBoard(line) {
    cells.forEach((c, i) => {
      const m = board[i] || '';
      c.textContent = m;
      c.dataset.m = m;
      c.classList.toggle('filled', !!m);
      c.classList.toggle('win', !!line && line.includes(i));
    });
  }
  function renderScore() {
    sc.x.textContent = st.x; sc.d.textContent = st.d; sc.o.textContent = st.o;
    if (mode === 'pvp') ctx.setScoreText(`${st.x} : ${st.o}`);
  }
  function setStatus() {
    if (finished) return;
    if (mode === 'ai') statusEl.textContent = locked ? 'ИИ думает…' : 'Твой ход — X';
    else statusEl.textContent = 'Ход игрока ' + turn;
  }
  function newRound() {
    board = Array(9).fill(null);
    turn = mode === 'pvp' ? starter : 'X';
    finished = false; locked = false;
    nextBtn.hidden = true;
    renderBoard();
    setStatus();
    if (mode === 'ai' && turn === 'O') { locked = true; setStatus(); ctx.timeout(aiMove, 450); }
  }
  function resetAll() {
    st = { x: 0, o: 0, d: 0 }; total = 0; starter = 'X';
    ctx.setSub(mode === 'ai' ? 'ai-' + diff : 'pvp');
    $('[data-k="xl"]', root).textContent = mode === 'ai' ? 'Ты (X)' : 'Игрок X';
    $('[data-k="ol"]', root).textContent = mode === 'ai' ? 'ИИ (O)' : 'Игрок O';
    diffSeg.hidden = mode !== 'ai';
    if (mode === 'ai') ctx.setScore(0); else ctx.setScoreText('0 : 0');
    renderScore();
    newRound();
  }
  function finishRound(res) {
    finished = true; locked = true;
    renderBoard(res.line);
    if (res.who === 'draw') {
      st.d++;
      if (mode === 'ai') { const p = DIFF[diff].mult; total += p; ctx.setScore(total); statusEl.textContent = `Ничья! +${p}`; }
      else statusEl.textContent = 'Ничья!';
      ctx.sfx('draw');
    } else if (mode === 'ai') {
      if (res.who === 'X') {
        const p = 3 * DIFF[diff].mult; total += p; st.x++;
        ctx.setScore(total); statusEl.textContent = `Победа! +${p}`; ctx.sfx('win');
      } else { st.o++; statusEl.textContent = 'ИИ победил'; ctx.sfx('lose'); }
    } else {
      res.who === 'X' ? st.x++ : st.o++;
      statusEl.textContent = `Победил ${res.who}!`; ctx.sfx('win');
    }
    if (mode === 'pvp') starter = starter === 'X' ? 'O' : 'X';
    renderScore();
    nextBtn.hidden = false;
  }
  function place(i) {
    board[i] = turn;
    ctx.sfx(turn === 'X' ? 'x' : 'o');
    const w = winnerOf(board);
    if (w) { renderBoard(w.line); finishRound(w); return; }
    if (board.every(Boolean)) { finishRound({ who: 'draw', line: null }); return; }
    renderBoard();
    turn = turn === 'X' ? 'O' : 'X';
    if (mode === 'ai' && turn === 'O') { locked = true; setStatus(); ctx.timeout(aiMove, 450); } else setStatus();
  }
  function aiMove() {
    if (finished) return;
    const empties = [];
    board.forEach((v, i) => { if (!v) empties.push(i); });
    if (!empties.length) return;
    const mv = Math.random() < DIFF[diff].rnd ? empties[rand(empties.length)] : bestMove(board);
    locked = false;
    place(mv);
  }

  ctx.listen(root, 'click', (e) => {
    const sb = e.target.closest('.seg button');
    if (sb) {
      const grp = sb.parentElement.dataset.g;
      $$('button', sb.parentElement).forEach((b) => b.classList.toggle('on', b === sb));
      if (grp === 'mode') mode = sb.dataset.v; else diff = sb.dataset.v;
      ctx.sfx('click');
      resetAll();
      return;
    }
    const cell = e.target.closest('.tcell');
    if (cell) {
      const i = +cell.dataset.i;
      if (locked || finished || board[i]) return;
      place(i);
      return;
    }
    if (e.target.closest('.next')) { ctx.sfx('click'); newRound(); }
  });

  resetAll();
}

/* ============================================================
   ИГРА 4 — MEMORY CARDS
   ============================================================ */
function memoryGame(root, ctx) {
  const LEVELS = { '4x3': { cols: 4, rows: 3 }, '4x4': { cols: 4, rows: 4 }, '6x4': { cols: 6, rows: 4 } };
  const ICONS = ['🚀', '👾', '🎮', '🕹️', '👻', '💎', '🔥', '⚡', '🎧', '🧩', '🎯', '🏆'];
  root.innerHTML = `
    <div class="memory">
      <div class="seg">
        <button data-v="4x3">Лёгкий 4×3</button>
        <button data-v="4x4" class="on">Средний 4×4</button>
        <button data-v="6x4">Сложный 6×4</button>
      </div>
      <div class="mem-info">
        <span>Ходы: <b data-k="moves">0</b></span>
        <span>Время: <b data-k="time">0:00</b></span>
        <span>Пары: <b data-k="pairs">0</b></span>
      </div>
      <div class="mem-wrap"><div class="mem-grid"></div></div>
    </div>`;
  const grid = $('.mem-grid', root);
  const wrap = $('.mem-wrap', root);
  const ov = makeOverlay(wrap);
  const movesEl = $('[data-k="moves"]', root), timeEl = $('[data-k="time"]', root), pairsEl = $('[data-k="pairs"]', root);
  let level = '4x4', deck, first, lock, moves, pairs, total, secs, started, timer = 0;
  ctx.onDestroy(() => clearInterval(timer));

  function build() {
    clearInterval(timer);
    const L = LEVELS[level];
    total = (L.cols * L.rows) / 2;
    deck = shuffle(ICONS.slice(0, total).flatMap((x) => [x, x]));
    grid.style.setProperty('--cols', L.cols);
    grid.innerHTML = deck.map((e, i) =>
      `<button class="mcard" data-i="${i}" aria-label="Карточка ${i + 1}"><span class="face front">❔</span><span class="face back">${e}</span></button>`
    ).join('');
    first = null; lock = false; moves = 0; pairs = 0; secs = 0; started = false;
    movesEl.textContent = '0'; timeEl.textContent = '0:00'; pairsEl.textContent = `0/${total}`;
    ov.hide();
    ctx.setSub(level);
    ctx.setScore(0);
  }
  function win() {
    clearInterval(timer);
    ctx.sfx('win');
    const rec = ctx.submit(moves);
    ov.show(`<h3>🎉 Победа!</h3><p>Ходов: <b>${moves}</b> · Время: <b>${fmtTime(secs)}</b></p>${rec ? '<p class="recmsg">🏆 Новый рекорд!</p>' : ''}<button class="btn primary" data-act="again">↻ Ещё раз</button>`);
  }
  function flip(btn) {
    if (lock || btn.classList.contains('flipped')) return;
    if (!started) {
      started = true;
      timer = setInterval(() => { secs++; timeEl.textContent = fmtTime(secs); }, 1000);
    }
    btn.classList.add('flipped');
    ctx.sfx('flip');
    if (first === null) { first = btn; return; }
    const a = first; first = null;
    moves++; ctx.setScore(moves); movesEl.textContent = moves;
    if (deck[+a.dataset.i] === deck[+btn.dataset.i]) {
      a.classList.add('matched'); btn.classList.add('matched');
      pairs++; pairsEl.textContent = `${pairs}/${total}`;
      ctx.sfx('match');
      if (pairs === total) ctx.timeout(win, 500);
    } else {
      lock = true;
      ctx.timeout(() => { ctx.sfx('miss'); a.classList.remove('flipped'); btn.classList.remove('flipped'); lock = false; }, 800);
    }
  }

  ctx.listen(root, 'click', (e) => {
    const sb = e.target.closest('.seg button');
    if (sb) {
      level = sb.dataset.v;
      $$('.seg button', root).forEach((b) => b.classList.toggle('on', b === sb));
      ctx.sfx('click'); build();
      return;
    }
    if (e.target.closest('[data-act="again"]')) { build(); return; }
    const card = e.target.closest('.mcard');
    if (card) flip(card);
  });

  build();
}

/* ============================================================
   ИГРА 5 — КАМЕНЬ / НОЖНИЦЫ / БУМАГА
   ============================================================ */
function rpsGame(root, ctx) {
  const H = { rock: '✊', paper: '✋', scissors: '✌️' };
  const NAME = { rock: 'Камень', paper: 'Бумага', scissors: 'Ножницы' };
  const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
  const KEYS = { 1: 'rock', 2: 'scissors', 3: 'paper' };
  root.innerHTML = `
    <div class="rps">
      <div class="rps-arena">
        <div class="hand-box"><div class="hand" data-k="p">✊</div><span>Ты</span></div>
        <div class="vs">VS</div>
        <div class="hand-box"><div class="hand cpu" data-k="c">✊</div><span>Компьютер</span></div>
      </div>
      <div class="rps-result" aria-live="polite">Сделай выбор!</div>
      <div class="rps-btns">
        <button class="rbtn" data-m="rock">✊<small>Камень <kbd>1</kbd></small></button>
        <button class="rbtn" data-m="scissors">✌️<small>Ножницы <kbd>2</kbd></small></button>
        <button class="rbtn" data-m="paper">✋<small>Бумага <kbd>3</kbd></small></button>
      </div>
      <div class="rps-stats">
        <div><span>Победы</span><b data-k="w">0</b></div>
        <div><span>Ничьи</span><b data-k="d">0</b></div>
        <div><span>Поражения</span><b data-k="l">0</b></div>
        <div><span>Серия</span><b data-k="s">0</b></div>
      </div>
    </div>`;
  const pH = $('[data-k="p"]', root), cH = $('[data-k="c"]', root), res = $('.rps-result', root);
  const btns = $$('.rbtn', root);
  const out = { w: $('[data-k="w"]', root), d: $('[data-k="d"]', root), l: $('[data-k="l"]', root), s: $('[data-k="s"]', root) };
  let w = 0, d = 0, l = 0, streak = 0, locked = false;

  function play(m) {
    if (locked) return;
    locked = true;
    btns.forEach((b) => { b.disabled = true; });
    const cpu = ['rock', 'paper', 'scissors'][rand(3)];
    pH.textContent = '✊'; cH.textContent = '✊';
    pH.className = 'hand shake'; cH.className = 'hand cpu shake';
    res.className = 'rps-result'; res.textContent = '…';
    ctx.sfx('tick');
    ctx.timeout(() => ctx.sfx('tick'), 250);
    ctx.timeout(() => ctx.sfx('tick'), 500);
    ctx.timeout(() => {
      pH.textContent = H[m]; cH.textContent = H[cpu];
      pH.className = 'hand'; cH.className = 'hand cpu';
      let msg, cls = '';
      if (m === cpu) {
        d++; msg = `Ничья — оба выбрали «${NAME[m]}»`; ctx.sfx('draw');
      } else if (BEATS[m] === cpu) {
        w++; streak++; cls = 'win'; pH.classList.add('win'); cH.classList.add('lose');
        msg = `Победа! ${NAME[m]} бьёт ${NAME[cpu].toLowerCase()}`; ctx.sfx('win');
        ctx.setScore(streak);
      } else {
        l++; streak = 0; cls = 'lose'; pH.classList.add('lose'); cH.classList.add('win');
        msg = `Поражение: ${NAME[cpu]} бьёт ${NAME[m].toLowerCase()}`; ctx.sfx('lose');
        ctx.setScore(0);
      }
      res.className = 'rps-result ' + cls; res.textContent = msg;
      out.w.textContent = w; out.d.textContent = d; out.l.textContent = l; out.s.textContent = streak;
      btns.forEach((b) => { b.disabled = false; });
      locked = false;
    }, 780);
  }

  ctx.listen(root, 'click', (e) => { const b = e.target.closest('.rbtn'); if (b) play(b.dataset.m); });
  ctx.listen(document, 'keydown', (e) => { if (KEYS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) play(KEYS[e.key]); });
}

/* ============================================================
   ИГРА 6 — REACTION TEST
   ============================================================ */
function reactionGame(root, ctx) {
  root.innerHTML = `
    <div class="reaction">
      <button class="react-pad s-idle" type="button"><span class="rp-big"></span><span class="rp-small"></span></button>
      <div class="react-stats">
        <div><span>Среднее (последние 5)</span><b data-k="avg">—</b></div>
        <div><span>Лучшее за сессию</span><b data-k="top">—</b></div>
      </div>
      <div class="react-hist"></div>
    </div>`;
  const pad = $('.react-pad', root), big = $('.rp-big', root), small = $('.rp-small', root);
  const avgEl = $('[data-k="avg"]', root), topEl = $('[data-k="top"]', root), hist = $('.react-hist', root);
  const TXT = {
    idle: ['Нажми, чтобы начать', 'Когда экран станет зелёным — жми как можно быстрее'],
    wait: ['Жди зелёного…', 'Не нажимай раньше времени!'],
    go: ['ЖМИ!', ''],
    early: ['Слишком рано! 😅', 'Нажми, чтобы попробовать снова']
  };
  const times = [];
  let state = 'idle', t0 = 0, timer = 0;
  ctx.onDestroy(() => clearTimeout(timer));

  function setState(s, b, sm) {
    state = s;
    pad.className = 'react-pad s-' + s;
    const t = TXT[s] || ['', ''];
    big.textContent = b !== undefined ? b : t[0];
    small.textContent = sm !== undefined ? sm : t[1];
  }
  const rate = (ms) => ms < 180 ? '⚡ Нечеловеческая реакция' : ms < 230 ? '🚀 Отлично' : ms < 300 ? '👍 Хорошо' : ms < 400 ? '🙂 Нормально' : '🐢 Можно быстрее';

  function stats() {
    const last5 = times.slice(-5);
    avgEl.textContent = last5.length ? Math.round(last5.reduce((a, b) => a + b, 0) / last5.length) + ' мс' : '—';
    const top = times.length ? Math.min(...times) : null;
    topEl.textContent = top !== null ? top + ' мс' : '—';
    hist.innerHTML = times.slice(-8).map((t) => `<span class="${t === top ? 'top' : ''}">${t} мс</span>`).join('');
  }
  function press() {
    if (state === 'idle' || state === 'early' || state === 'result') {
      setState('wait');
      timer = setTimeout(() => { t0 = performance.now(); setState('go'); ctx.sfx('go'); }, 1200 + Math.random() * 2800);
    } else if (state === 'wait') {
      clearTimeout(timer);
      setState('early');
      ctx.sfx('error');
    } else if (state === 'go') {
      const ms = Math.round(performance.now() - t0);
      times.push(ms);
      ctx.setScore(ms);
      ctx.submit(ms);
      setState('result', ms + ' мс', rate(ms) + ' · нажми, чтобы повторить');
      ctx.sfx(ms < 300 ? 'win' : 'tick');
      stats();
    }
  }

  ctx.listen(pad, 'pointerdown', (e) => { e.preventDefault(); press(); });
  ctx.listen(document, 'keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(); }
  });
  setState('idle');
  stats();
}

/* ============================================================
   ИГРА 7 — CLICKER
   ============================================================ */
function clickerGame(root, ctx) {
  const UPS = [
    { icon: '👆', name: 'Сильный клик', desc: '+1 к силе клика', base: 15, grow: 1.45, apply: (s) => { s.perClick += 1; } },
    { icon: '🤖', name: 'Авто-кликер', desc: '+1 монета / сек', base: 50, grow: 1.5, apply: (s) => { s.perSec += 1; } },
    { icon: '⛏️', name: 'Майнер', desc: '+6 монет / сек', base: 400, grow: 1.55, apply: (s) => { s.perSec += 6; } },
    { icon: '🔮', name: 'Множитель', desc: '×1.25 ко всему доходу', base: 1500, grow: 2.2, apply: (s) => { s.mult *= 1.25; } },
    { icon: '🛰️', name: 'Спутниковая ферма', desc: '+40 монет / сек', base: 5000, grow: 1.6, apply: (s) => { s.perSec += 40; } },
    { icon: '⚛️', name: 'Квантовое ядро', desc: '+300 монет / сек', base: 40000, grow: 1.65, apply: (s) => { s.perSec += 300; } }
  ];
  const s = { coins: 0, total: 0, perClick: 1, perSec: 0, mult: 1, lv: UPS.map(() => 0) };
  const cost = (i) => Math.ceil(UPS[i].base * Math.pow(UPS[i].grow, s.lv[i]));
  const fmtRate = (n) => n < 10 ? String(Math.round(n * 10) / 10) : fmtNum(n);

  root.innerHTML = `
    <div class="clicker">
      <div class="ck-top">
        <div class="ck-coins"><b data-k="coins">0</b><span>монет</span></div>
        <div class="ck-rates"><span>за клик: <b data-k="pc">1</b></span><span>в секунду: <b data-k="ps">0</b></span></div>
      </div>
      <div class="ck-orb-wrap"><button class="orb-btn" type="button" aria-label="Кликнуть">💠</button></div>
      <div class="ck-ups"></div>
    </div>`;
  const coinsEl = $('[data-k="coins"]', root), pcEl = $('[data-k="pc"]', root), psEl = $('[data-k="ps"]', root);
  const orb = $('.orb-btn', root), wrap = $('.ck-orb-wrap', root), upsBox = $('.ck-ups', root);
  let upEls = [];

  function renderUps() {
    upsBox.innerHTML = UPS.map((u, i) => `
      <button class="up" type="button" data-i="${i}">
        <span class="ui">${u.icon}</span>
        <span class="ut"><b>${u.name}</b><small>${u.desc}</small></span>
        <span class="ur">Ур. ${s.lv[i]}<em>🪙 ${fmtNum(cost(i))}</em></span>
      </button>`).join('');
    upEls = $$('.up', upsBox);
    refresh();
  }
  function refresh() {
    coinsEl.textContent = fmtNum(s.coins);
    pcEl.textContent = fmtRate(s.perClick * s.mult);
    psEl.textContent = fmtRate(s.perSec * s.mult);
    upEls.forEach((el, i) => el.classList.toggle('afford', s.coins >= cost(i)));
  }
  function floatText(txt, x, y) {
    const f = document.createElement('span');
    f.className = 'float'; f.textContent = txt;
    f.style.left = x + 'px'; f.style.top = y + 'px';
    wrap.appendChild(f);
    setTimeout(() => f.remove(), 900);
  }
  function tap(x, y) {
    const g = s.perClick * s.mult;
    s.coins += g; s.total += g;
    ctx.sfx('tap');
    orb.classList.add('hit');
    setTimeout(() => orb.classList.remove('hit'), 70);
    floatText('+' + fmtRate(g), x, y);
    refresh();
    ctx.setScore(Math.floor(s.total));
  }
  function buy(i) {
    const el = upEls[i];
    if (s.coins < cost(i)) {
      ctx.sfx('error');
      el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
      return;
    }
    s.coins -= cost(i);
    s.lv[i]++;
    UPS[i].apply(s);
    ctx.sfx('buy');
    renderUps();
  }

  ctx.listen(orb, 'pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    tap(e.clientX - r.left, e.clientY - r.top);
  });
  ctx.listen(upsBox, 'click', (e) => { const b = e.target.closest('.up'); if (b) buy(+b.dataset.i); });
  ctx.listen(document, 'keydown', (e) => {
    if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest('.up')) return;
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    tap(r.width / 2 + (Math.random() - 0.5) * 60, r.height / 2 + (Math.random() - 0.5) * 40);
  });
  ctx.interval(() => {
    if (s.perSec > 0) {
      const g = (s.perSec * s.mult) / 10;
      s.coins += g; s.total += g;
      ctx.setScore(Math.floor(s.total));
    }
    refresh();
  }, 100);

  renderUps();
}

/* ============================================================
   ИГРА 8 — GUESS THE NUMBER
   ============================================================ */
function guessGame(root, ctx) {
  const LV = {
    easy: { max: 50, tries: 8, mult: 1 },
    mid: { max: 100, tries: 8, mult: 2 },
    hard: { max: 500, tries: 9, mult: 3 }
  };
  root.innerHTML = `
    <div class="guess">
      <div class="seg">
        <button data-v="easy">Лёгкий 1–50</button>
        <button data-v="mid" class="on">Средний 1–100</button>
        <button data-v="hard">Сложный 1–500</button>
      </div>
      <div class="g-lives" data-k="lives" aria-label="Жизни"></div>
      <div class="g-range">Я загадал число от <b data-k="min">1</b> до <b data-k="max">100</b></div>
      <div class="g-track"><div class="g-fill"></div></div>
      <div class="g-bounds"><span data-k="lo">1</span><span data-k="hi">100</span></div>
      <div class="g-tries" data-k="tries" aria-label="Попытки"></div>
      <form class="g-form" autocomplete="off">
        <input type="number" inputmode="numeric" step="1" placeholder="Твоё число" aria-label="Твоё число">
        <button class="btn primary" type="submit">Проверить</button>
      </form>
      <div class="g-msg" aria-live="polite"></div>
      <div class="g-hist"></div>
      <button class="btn next" type="button" hidden>Следующий раунд →</button>
    </div>`;
  const $k = (k) => $(`[data-k="${k}"]`, root);
  const input = $('input', root), form = $('.g-form', root), msg = $('.g-msg', root), hist = $('.g-hist', root);
  const nextBtn = $('.next', root), fill = $('.g-fill', root);
  const ov = makeOverlay($('.guess', root));

  let lvl = 'mid', secret, lo, hi, left, history, score, lives, roundOver, dead;

  function renderTop() {
    const L = LV[lvl];
    $k('lives').textContent = '❤️'.repeat(lives) + '🖤'.repeat(3 - lives);
    $k('min').textContent = 1; $k('max').textContent = L.max;
    $k('lo').textContent = lo; $k('hi').textContent = hi;
    const span = Math.max(1, L.max - 1);
    fill.style.left = ((lo - 1) / span) * 100 + '%';
    fill.style.width = Math.max(1.5, ((hi - lo) / span) * 100) + '%';
    $k('tries').innerHTML = Array.from({ length: L.tries }, (_, i) => `<span class="dot ${i < left ? '' : 'off'}"></span>`).join('');
    hist.innerHTML = history.map((h) => `<span class="${h.v < secret ? 'lo' : 'hi'}">${h.v} ${h.v < secret ? '↑' : '↓'}</span>`).join('');
  }
  function setMsg(t, cls) { msg.textContent = t; msg.className = 'g-msg ' + (cls || ''); }
  function newRound() {
    const L = LV[lvl];
    secret = 1 + rand(L.max);
    lo = 1; hi = L.max; left = L.tries; history = []; roundOver = false;
    input.disabled = false; input.value = '';
    form.querySelector('button').disabled = false;
    nextBtn.hidden = true;
    setMsg('Введи число и нажми «Проверить»');
    renderTop();
    if (!/Mobi|Android/i.test(navigator.userAgent)) input.focus();
  }
  function resetAll() {
    score = 0; lives = 3; dead = false;
    ov.hide();
    ctx.setScore(0);
    newRound();
  }
  function endRound() {
    roundOver = true;
    input.disabled = true;
    form.querySelector('button').disabled = true;
    nextBtn.hidden = false;
    renderTop();
  }
  function submitGuess() {
    if (roundOver || dead) return;
    const L = LV[lvl];
    const raw = input.value.trim();
    const v = Number(raw);
    if (raw === '' || !Number.isInteger(v) || v < 1 || v > L.max) {
      input.classList.remove('bad'); void input.offsetWidth; input.classList.add('bad');
      ctx.sfx('error');
      setMsg(`Введи целое число от 1 до ${L.max}`, 'fail');
      return;
    }
    input.value = '';
    if (history.some((h) => h.v === v)) { setMsg('Это число уже было — попробуй другое', 'fail'); ctx.sfx('error'); return; }
    history.push({ v });
    left--;
    if (v === secret) {
      const pts = (left + 1) * 10 * L.mult;
      score += pts;
      ctx.setScore(score);
      setMsg(`🎉 Верно! Это ${secret}. +${pts} очков`, 'ok');
      ctx.sfx('win');
      endRound();
      return;
    }
    if (v < secret) { lo = Math.max(lo, v + 1); setMsg('Загаданное число БОЛЬШЕ ↑', 'up-m'); }
    else { hi = Math.min(hi, v - 1); setMsg('Загаданное число МЕНЬШЕ ↓', 'down-m'); }
    if (Math.abs(v - secret) <= Math.max(2, Math.round(L.max * 0.04))) msg.textContent += ' · 🔥 Горячо!';
    ctx.sfx('tick');
    if (left <= 0) {
      lives--;
      ctx.sfx('lose');
      setMsg(`Попытки закончились. Было число ${secret}`, 'fail');
      endRound();
      if (lives <= 0) {
        dead = true;
        nextBtn.hidden = true;
        ctx.timeout(() => {
          ov.show(`<h3>Игра окончена</h3><p>Было число <b>${secret}</b><br>Итоговый счёт: <b>${score}</b></p><button class="btn primary" data-act="again">↻ Играть снова</button>`);
        }, 700);
      }
      return;
    }
    renderTop();
    input.focus();
  }

  ctx.listen(form, 'submit', (e) => { e.preventDefault(); submitGuess(); });
  ctx.listen(root, 'click', (e) => {
    const sb = e.target.closest('.seg button');
    if (sb) {
      lvl = sb.dataset.v;
      $$('.seg button', root).forEach((b) => b.classList.toggle('on', b === sb));
      ctx.sfx('click');
      newRound();
      return;
    }
    if (e.target.closest('.next')) { ctx.sfx('click'); newRound(); return; }
    if (e.target.closest('[data-act="again"]')) resetAll();
  });
  ctx.listen(document, 'keydown', (e) => {
    if (e.key === 'Enter' && roundOver && !dead && e.target.tagName !== 'BUTTON') { e.preventDefault(); newRound(); }
  });

  resetAll();
}

/* ============================================================
   Каталог игр
   ============================================================ */
const CATS = {
  arcade: { name: 'Аркады', icon: '🕹️' },
  puzzle: { name: 'Головоломки', icon: '🧩' },
  board: { name: 'Настольные', icon: '♟️' }
};

const GAMES = [
  {
    id: 'snake', title: 'Snake', cat: 'arcade', icon: '🐍', color: '#a855f7',
    desc: 'Классическая змейка: ешь, расти и не врезайся в стены и в себя.',
    tags: 'змейка змея snake классика', scoreLabel: 'Счёт',
    help: 'Стрелки или WASD — поворот · Пробел — пауза · На телефоне: свайп по полю или кнопки.',
    create: snakeGame
  },
  {
    id: '2048', title: '2048', cat: 'puzzle', icon: '🔢', color: '#ec4899',
    desc: 'Сдвигай плитки и объединяй одинаковые числа, чтобы получить 2048.',
    tags: 'числа плитки головоломка merge', scoreLabel: 'Счёт',
    help: 'Стрелки или WASD — сдвиг плиток · На телефоне: свайп по полю.',
    create: game2048
  },
  {
    id: 'tictactoe', title: 'Tic Tac Toe', cat: 'board', icon: '❌', color: '#38bdf8',
    desc: 'Крестики-нолики против умного ИИ или с другом за одним экраном.',
    tags: 'крестики нолики tic tac toe ии друг', scoreLabel: 'Очки',
    help: 'Победа в раунде — 3 очка, ничья — 1, умноженные на сложность. Рекорд — по каждой сложности.',
    subs: { 'ai-easy': 'Легко', 'ai-mid': 'Средне', 'ai-hard': 'Невозможно' },
    create: tttGame
  },
  {
    id: 'memory', title: 'Memory Cards', cat: 'puzzle', icon: '🃏', color: '#d946ef',
    desc: 'Переворачивай карточки и находи пары за минимум ходов.',
    tags: 'память карточки пары memory', scoreLabel: 'Ходы', lower: true,
    fmt: (v) => v + ' ход.',
    help: 'Чем меньше ходов — тем лучше. Рекорд сохраняется отдельно для каждого размера поля.',
    subs: { '4x3': '4×3', '4x4': '4×4', '6x4': '6×4' },
    create: memoryGame
  },
  {
    id: 'rps', title: 'Rock Paper Scissors', cat: 'board', icon: '✌️', color: '#6366f1',
    desc: 'Камень, ножницы, бумага против компьютера. Собери серию побед!',
    tags: 'камень ножницы бумага rps серия', scoreLabel: 'Серия',
    fmt: (v) => v + ' подряд',
    help: 'Клавиши 1 / 2 / 3 — камень / ножницы / бумага. Счёт — текущая серия побед, поражение обнуляет её.',
    create: rpsGame
  },
  {
    id: 'reaction', title: 'Reaction Test', cat: 'arcade', icon: '⚡', color: '#f43f5e',
    desc: 'Проверь реакцию: жми, как только экран станет зелёным.',
    tags: 'реакция скорость тест reaction', scoreLabel: 'Время', lower: true,
    fmtScore: (n) => (n ? n + ' мс' : '—'), fmt: (v) => v + ' мс',
    help: 'Нажми по экрану или Пробел. Рекорд — самое быстрое время в миллисекундах.',
    create: reactionGame
  },
  {
    id: 'clicker', title: 'Clicker', cat: 'arcade', icon: '💠', color: '#8b5cf6',
    desc: 'Кликай по кристаллу, покупай улучшения и строй империю монет.',
    tags: 'кликер клики монеты idle clicker', scoreLabel: 'Монеты',
    fmtScore: fmtNum, fmt: fmtNum,
    help: 'Клик или Пробел — добыча монет. Улучшения дают пассивный доход. Счёт — всего заработано за забег.',
    create: clickerGame
  },
  {
    id: 'guess', title: 'Guess the Number', cat: 'puzzle', icon: '🎯', color: '#0ea5e9',
    desc: 'Угадай загаданное число за ограниченное число попыток.',
    tags: 'угадай число guess number логика', scoreLabel: 'Очки',
    help: 'У тебя 3 жизни. Чем меньше попыток потрачено и чем выше сложность — тем больше очков.',
    create: guessGame
  }
];

/* ============================================================
   Игровое окно
   ============================================================ */
const gw = $('#gameWindow'), gameRoot = $('#gameRoot'), gameTitle = $('#gameTitle');
const scoreEl = $('#score'), bestEl = $('#best');
const BASE_TITLE = document.title;
const GM = { game: null, ctx: null };
let plays = Number(LS.get('playzone:plays', 0)) || 0;

function refreshBest(ctx) {
  const g = ctx.game;
  const v = Records.get(g.id, ctx.sub);
  bestEl.textContent = v === null ? '—' : (g.fmt ? g.fmt(v) : v);
}

function makeCtx(g) {
  const cleanups = [];
  const announced = {};
  const ctx = {
    game: g, sub: '', score: 0,
    sfx: (n) => Sound.play(n),
    listen(target, ev, fn, opts) {
      target.addEventListener(ev, fn, opts);
      cleanups.push(() => target.removeEventListener(ev, fn, opts));
    },
    timeout(fn, ms) { const id = setTimeout(fn, ms); cleanups.push(() => clearTimeout(id)); return id; },
    interval(fn, ms) { const id = setInterval(fn, ms); cleanups.push(() => clearInterval(id)); return id; },
    onDestroy(fn) { cleanups.push(fn); },
    setScore(n) {
      ctx.score = n;
      const t = String(g.fmtScore ? g.fmtScore(n) : n);
      if (scoreEl.textContent !== t) scoreEl.textContent = t;
      if (!g.lower && n > 0) ctx.submit(n);
    },
    setScoreText(t) { scoreEl.textContent = t; },
    setSub(sub) { ctx.sub = sub; refreshBest(ctx); },
    submit(score, sub) {
      if (sub === undefined) sub = ctx.sub;
      const prior = Records.get(g.id, sub);
      if (!Records.submit(g, score, sub)) return false;
      refreshBest(ctx);
      if (prior !== null && !announced[sub]) {
        announced[sub] = true;
        toast('🏆 Новый рекорд!');
        Sound.play('record');
        bump(bestEl.parentElement);
      }
      return true;
    },
    destroy() { while (cleanups.length) { try { cleanups.pop()(); } catch (e) { /* ignore */ } } }
  };
  return ctx;
}

function stopGame() {
  if (GM.ctx) { GM.ctx.destroy(); GM.ctx = null; }
}

function startGame() {
  stopGame();
  const g = GM.game;
  if (!g) return;
  gameRoot.innerHTML = '';
  const ctx = makeCtx(g);
  GM.ctx = ctx;
  scoreEl.textContent = '0';
  ctx.setScore(0);
  refreshBest(ctx);
  plays++;
  LS.set('playzone:plays', plays);
  try {
    g.create(gameRoot, ctx);
  } catch (err) {
    console.error(err);
    gameRoot.innerHTML = '<p class="err">Не удалось запустить игру. Обнови страницу.</p>';
  }
}

let lastFocusId = null;
function showGame(g) {
  if (GM.game === g) return;
  if (GM.game) { stopGame(); }
  GM.game = g;
  lastFocusId = g.id;
  gw.style.setProperty('--c', g.color);
  gameTitle.textContent = g.title;
  $('#scoreLabel').textContent = g.scoreLabel || 'Счёт';
  $('#gameHelp').textContent = g.help || '';
  gw.hidden = false;
  gw.scrollTop = 0;
  document.body.classList.add('no-scroll');
  document.title = g.title + ' — PLAYZONE';
  startGame();
  $('#backBtn').focus({ preventScroll: true });
}

function hideGame() {
  if (!GM.game) return;
  stopGame();
  GM.game = null;
  gw.hidden = true;
  gameRoot.innerHTML = '';
  document.body.classList.remove('no-scroll');
  document.title = BASE_TITLE;
  renderCards(); renderRecords(); renderStats();
  const card = lastFocusId && $(`.card[data-id="${lastFocusId}"]`);
  if (card) card.focus({ preventScroll: true });
}

function route() {
  const m = location.hash.match(/^#\/game\/([\w-]+)/);
  const g = m && GAMES.find((x) => x.id === m[1]);
  if (g) showGame(g); else hideGame();
}

function openGame(id) {
  try { history.pushState({ game: id }, '', '#/game/' + id); } catch (e) { location.hash = '#/game/' + id; return; }
  route();
}

function closeToMenu() {
  if (history.state && history.state.game) { history.back(); return; }
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  route();
}

/* ============================================================
   Главная: поиск, категории, карточки, рекорды
   ============================================================ */
let activeCat = 'all';
const searchEl = $('#search'), cardsEl = $('#cards'), chipsEl = $('#chips');

function recordsFor(g) {
  const out = [];
  Object.keys(Records.data).forEach((k) => {
    if (k === g.id || k.startsWith(g.id + ':')) out.push({ sub: k.slice(g.id.length + 1), v: Records.data[k] });
  });
  return out;
}
const fmtRec = (g, v) => (g.fmt ? g.fmt(v) : v);
const subLabel = (g, sub) => (sub ? ((g.subs && g.subs[sub]) || sub) : '');

function cardRecord(g) {
  const r = recordsFor(g);
  if (!r.length) return 'Рекорда ещё нет';
  if (r.length === 1) return '🏆 ' + fmtRec(g, r[0].v) + (r[0].sub ? ' · ' + subLabel(g, r[0].sub) : '');
  return '🏆 Рекордов: ' + r.length;
}

function renderChips() {
  const items = [{ id: 'all', name: 'Все', icon: '✨', n: GAMES.length }].concat(
    Object.keys(CATS).map((id) => ({ id, name: CATS[id].name, icon: CATS[id].icon, n: GAMES.filter((g) => g.cat === id).length }))
  );
  chipsEl.innerHTML = items.map((c) =>
    `<button class="chip ${c.id === activeCat ? 'on' : ''}" type="button" data-cat="${c.id}" aria-pressed="${c.id === activeCat}">${c.icon} ${c.name}<small>${c.n}</small></button>`
  ).join('');
}

function renderCards() {
  const q = searchEl.value.trim().toLowerCase();
  const list = GAMES.filter((g) => {
    if (activeCat !== 'all' && g.cat !== activeCat) return false;
    if (!q) return true;
    return (g.title + ' ' + g.desc + ' ' + g.tags + ' ' + CATS[g.cat].name).toLowerCase().includes(q);
  });
  cardsEl.innerHTML = list.map((g, i) => `
    <article class="card" data-id="${g.id}" tabindex="0" role="button" aria-label="Играть в ${g.title}" style="--c:${g.color};--i:${i}">
      <div class="card-art"><span class="card-ico" aria-hidden="true">${g.icon}</span></div>
      <div class="card-body">
        <span class="tag">${CATS[g.cat].name}</span>
        <h3>${g.title}</h3>
        <p>${g.desc}</p>
      </div>
      <div class="card-foot">
        <span class="rec">${cardRecord(g)}</span>
        <span class="play">▶ Играть</span>
      </div>
    </article>`).join('');
  $('#empty').hidden = list.length > 0;
  $('#countLabel').textContent = list.length === GAMES.length ? `${GAMES.length} игр` : `Найдено: ${list.length} из ${GAMES.length}`;
}

function renderRecords() {
  $('#recList').innerHTML = GAMES.map((g) => {
    const r = recordsFor(g);
    const body = r.length
      ? `<div class="rv">${r.map((x) => `<span>${x.sub ? subLabel(g, x.sub) + ': ' : ''}${fmtRec(g, x.v)}</span>`).join('')}</div>`
      : '<div class="none">Пока нет рекордов — стань первым!</div>';
    return `<div class="rec-item"><div class="ri">${g.icon}</div><div><h4>${g.title}</h4>${body}</div></div>`;
  }).join('');
}

function renderStats() {
  $('#stGames').textContent = GAMES.length;
  $('#stRecords').textContent = Records.count();
  $('#stPlays').textContent = plays;
}

/* ============================================================
   События и инициализация
   ============================================================ */
chipsEl.addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  activeCat = b.dataset.cat;
  Sound.play('click');
  renderChips(); renderCards();
});

searchEl.addEventListener('input', () => {
  renderCards();
  const top = $('#catalog').getBoundingClientRect().top;
  if (top > 260 || top < -40) $('#catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
searchEl.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { searchEl.value = ''; renderCards(); searchEl.blur(); }
});
$('#resetSearch').addEventListener('click', () => {
  searchEl.value = ''; activeCat = 'all'; renderChips(); renderCards();
});

cardsEl.addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (c) { Sound.play('click'); openGame(c.dataset.id); }
});
cardsEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const c = e.target.closest('.card');
  if (c) { e.preventDefault(); openGame(c.dataset.id); }
});
cardsEl.addEventListener('pointermove', (e) => {
  const c = e.target.closest('.card');
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
  c.style.setProperty('--my', (e.clientY - r.top) + 'px');
});

$('#ctaPlay').addEventListener('click', () => $('#catalog').scrollIntoView({ behavior: 'smooth', block: 'start' }));
$('#ctaRandom').addEventListener('click', () => { Sound.play('click'); openGame(GAMES[rand(GAMES.length)].id); });
$('#logo').addEventListener('click', (e) => {
  e.preventDefault();
  if (GM.game) closeToMenu();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
$('#resetRecords').addEventListener('click', () => {
  if (!Records.count()) { toast('Рекордов пока нет'); return; }
  if (confirm('Удалить все рекорды? Это действие нельзя отменить.')) {
    Records.clear(); renderCards(); renderRecords(); renderStats(); toast('Рекорды сброшены');
  }
});

$('#soundBtn').addEventListener('click', () => Sound.toggle());
$('#gwSound').addEventListener('click', () => Sound.toggle());
$('#backBtn').addEventListener('click', () => { Sound.play('click'); closeToMenu(); });
$('#restartBtn').addEventListener('click', () => { Sound.play('click'); startGame(); $('#restartBtn').blur(); });

document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''));
  if (e.key === 'Escape' && GM.game) { closeToMenu(); return; }
  if (e.key === '/' && !GM.game && !typing) { e.preventDefault(); searchEl.focus(); }
});

window.addEventListener('popstate', route);
window.addEventListener('hashchange', route);
document.addEventListener('pointerdown', () => { if (!Sound.muted) Sound.ensure(); }, { once: true });

$('#year').textContent = new Date().getFullYear();
syncSound();
renderChips();
renderCards();
renderRecords();
renderStats();
route();

})();
