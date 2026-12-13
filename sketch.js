const ROWS = 12;
const COLS = 60;

const COL_RATIO = 3.35;
const ROW_RATIO = 2.0;
const CORNER_RATIO = 5;
const BLEED = 0.5;
const SOFT_EDGE = 0.6;
const PAD = 1.2;
const MIN_LABEL = 5.5;
const FONT_SCALE = 0.845;

const MAGNIFY = 4;
const REACH_COLS = 10;
const REACH_ROWS = 5;
const DECAY_COLS = 1;
const DECAY_ROWS = 1;
const FADE_ROWS = 8;

const SHARP = 1;
const BLURRED = 14;
const BLUR_SIZE = 0.4;
const FAR_OPACITY = 0.2;

const DISC_SIZE = 2.5;
const DISC_GAP = 2;
const DISC_SOFT_EDGE = 0.3;

const SKY_SIZE = 2.5;
const SKY_GAP = 2;
const SKY_SOFT_EDGE = 0.3;

const PAPER = '#dfe8e2';
const HOUR_INK = '#ff7fb4';
const MINUTE_INK = '#ffe600';
const TEXT_INK = '#5c6b70';
const BAND_TEXT = '#ffffff';
const DISC_INK = '#2fb4f7';
const DISC_REST = '#bddbe6';
const SUN_INK = '#fbba52';
const MOON_INK = '#9e5bb1';

const GLIDE_MS = 1200;
const BLINK_SECONDS = 1;
const BLINK_LOW = 0;
const JUMP_SECONDS = 1;
const JUMP_HEIGHT = 3;
const JUMP_GROWTH = 0.2;
const FIRST_BOUNCE = 4 / 7;

let cellW, cellH, labelSize;
let gridX, gridY, gridH;
let matrixLayer;
let bandLayer;
let blurLayer;
let drawnFor = '';
let hourPos;
let minutePos;
let goal;
let cameFrom;
let glide = 1;
let glideStart = 0;
let goalLabels;
let oldLabels;
let timeOverride = null;
let overrideRuns = false;
let lastMinute = null;

function setup() {
  document.body.style.backgroundColor = PAPER;
  const canvasSize = layout();
  createCanvas(canvasSize.w, canvasSize.h).style('display', 'block');
  createLayers();
  readTimeOverride();
  loadClockFont();

  goal = cellFor(currentTime());
  goalLabels = labelsAround(goal);
  hourPos = goal.row;
  minutePos = goal.col;
}

function createLayers() {
  for (const layer of [matrixLayer, bandLayer, blurLayer]) {
    if (layer) layer.remove();
  }
  matrixLayer = createGraphics(width, height);
  bandLayer = createGraphics(width, height);
  blurLayer = createGraphics(width, height);
  drawnFor = '';
}

function loadClockFont() {
  const font = new FontFace('ClockFont', 'url("OCRABold.ttf")', { weight: 'bold' });
  font.load().then(
    () => {
      document.fonts.add(font);
      drawnFor = '';
    },
    () => console.warn('OCRABold.ttf did not load; using a fallback font.')
  );
}

function draw() {
  const t = currentTime();
  moveBands(cellFor(t));
  onMinuteChange(t);

  const state = `${goal.row} ${goal.col} ${glide}`;
  const moved = state !== drawnFor;
  if (moved) drawMatrix(matrixLayer);
  image(matrixLayer, 0, 0);
  drawColon(t.s);

  if (moved) makeBlur(blurLayer);
  image(blurLayer, 0, 0);
  drawnFor = state;

  drawSeconds(t.s);
  drawSky();
}

function windowResized() {
  if (!matrixLayer) return;
  pixelDensity(ceil(window.devicePixelRatio));
  const canvasSize = layout();
  resizeCanvas(canvasSize.w, canvasSize.h, true);
  createLayers();
  goalLabels = labelsAround(goal);
  if (glide < 1) oldLabels = labelsAround(cameFrom);
  scrollToNow();
  redraw();
}

function warpAround(cell, u, v) {
  const uIn = constrain(u, 0, COLS);
  const vIn = constrain(v, 0, ROWS);
  const focusCol = cell.col + 0.5;
  const focusRow = cell.row + 0.5;
  const col = widened(uIn, focusCol, bell((vIn - focusRow) / FADE_ROWS));
  const row = vIn + growth(vIn, focusRow, REACH_ROWS, DECAY_ROWS) * swelling(col, focusCol);
  return {
    x: gridX + col * cellW + (u - uIn),
    y: gridY + row * cellH + (v - vIn),
  };
}

function warp(u, v) {
  const to = warpAround(goal, u, v);
  return glide === 1 ? to : inBetween(warpAround(cameFrom, u, v), to);
}

function inBetween(from, to) {
  const result = {};
  for (const name in to) result[name] = lerp(from[name], to[name], glide);
  return result;
}

function bell(d) {
  return (1 + cos(PI * constrain(d, -1, 1))) / 2;
}

function growth(p, focus, reach, decay) {
  const d = min(abs(p - focus) / reach, 1);
  const power = 2 * decay + 1;
  const shift = (MAGNIFY - 1) * reach * (1 - pow(1 - d, power)) / power;
  return p < focus ? -shift : shift;
}

function maxSwell() {
  return growth(REACH_ROWS, 0, REACH_ROWS, DECAY_ROWS);
}

function squeezed(p, focus) {
  const grown = (q) => q + growth(q, focus, REACH_COLS, DECAY_COLS);
  return map(grown(p), grown(0), grown(COLS), 0, COLS);
}

function widened(u, focus, near) {
  const centre = constrain(squeezed(focus, focus), COLS - 1.25 * (COLS - focus), 1.25 * focus);
  const far = u < focus ? map(u, 0, focus, 0, centre) : map(u, focus, COLS, centre, COLS);
  return lerp(far, squeezed(u, focus), near);
}

function swelling(x, focus) {
  const middle = squeezed(focus, focus);
  const end = squeezed(focus + (x < middle ? -REACH_COLS : REACH_COLS), focus);
  return bell((x - middle) / (end - middle));
}

function labelAround(cell, focus, u, v) {
  const middle = warpAround(cell, u, v);
  const left = warpAround(cell, u - 0.5, v);
  const right = warpAround(cell, u + 0.5, v);
  const top = warpAround(cell, u, v - 0.5);
  const bottom = warpAround(cell, u, v + 0.5);
  const scaleX = (right.x - left.x) / cellW;
  const scaleY = (bottom.y - top.y) / cellH;
  const distance = dist(0, 0, (middle.x - focus.x) / focus.w * 2, (middle.y - focus.y) / focus.h * 2);
  const far = constrain((distance - SHARP) / (BLURRED - SHARP), 0, 1);
  return {
    x: middle.x,
    y: middle.y,
    size: labelSize * min(scaleX, scaleY),
    angle: atan2(right.y - left.y, right.x - left.x),
    opacity: lerp(1, FAR_OPACITY, far),
  };
}

function cellBox(cell) {
  const a = warpAround(cell, cell.col, cell.row);
  const b = warpAround(cell, cell.col + 1, cell.row + 1);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: b.x - a.x, h: b.y - a.y };
}

function labelsAround(cell) {
  const labels = [];
  const focus = cellBox(cell);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      labels.push(labelAround(cell, focus, col + 0.5, row + 0.5));
    }
  }
  return labels;
}

function labelNow(i) {
  return glide === 1 ? goalLabels[i] : inBetween(oldLabels[i], goalLabels[i]);
}

function drawArea(g, { u0, v0, u1, v1 }) {
  const us = stops(u0, u1, COLS);
  const vs = stops(v0, v1, ROWS);
  const corners = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const sides = [
    us.map((u) => warp(u, v0)),
    vs.map((v) => warp(u1, v)),
    us.map((u) => warp(u, v1)).reverse(),
    vs.map((v) => warp(u0, v)).reverse(),
  ];
  const shortest = min(sides.map((side) => apart(side[0], side[side.length - 1])));
  const radii = corners.map(([u, v]) => {
    const i = floor(constrain(v, 0, ROWS - 1)) * COLS + floor(constrain(u, 0, COLS - 1));
    return min(shortest / 2, CORNER_RATIO * labelNow(i).size);
  });

  g.beginShape();
  sides.forEach((side, i) => {
    const a = side[0];
    const b = side[side.length - 1];
    const ra = radii[i];
    const rb = radii[(i + 1) % 4];
    const middle = side.filter((p) => apart(p, a) > ra && apart(p, b) > rb);
    const first = towards(a, middle[0] || b, ra);
    const last = towards(b, middle[middle.length - 1] || a, rb);
    if (i === 0) g.vertex(first.x, first.y);
    for (const p of middle) g.vertex(p.x, p.y);
    g.vertex(last.x, last.y);
    const next = sides[(i + 1) % 4];
    const onward = next.find((p) => apart(p, b) > rb) || next[next.length - 1];
    const end = towards(b, onward, rb);
    g.quadraticVertex(b.x, b.y, end.x, end.y);
  });
  g.endShape(CLOSE);
}

function drawSoftly(g, ink, softness, shape) {
  const ctx = g.drawingContext;
  const away = 2 * width;
  g.push();
  if (softness > 0) {
    g.fill(0);
    g.translate(-away, 0);
    ctx.shadowColor = color(ink).toString();
    ctx.shadowBlur = softness * g.pixelDensity();
    ctx.shadowOffsetX = away * g.pixelDensity();
  } else {
    g.fill(ink);
  }
  shape();
  g.pop();
}

function stops(a, b, n) {
  const list = [a];
  for (let p = max(0, floor(a * 4) / 4); p <= min(n, b); p += 0.25) {
    if (p > a && p < b) list.push(p);
  }
  list.push(b);
  return list;
}

function apart(p, q) {
  return dist(p.x, p.y, q.x, q.y);
}

function towards(p, q, r) {
  const t = r / max(apart(p, q), 0.001);
  return { x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) };
}

function spans(pos, n) {
  return [pos, pos - n]
    .map((p) => [max(p, 0), min(p + 1, n)])
    .filter(([start, end]) => end > start);
}

function hourBands() {
  const bleed = BLEED * labelSize;
  return spans(hourPos, ROWS).map(([v0, v1]) => ({ u0: -bleed, v0, u1: COLS + bleed, v1 }));
}

function minuteBands() {
  const bleed = BLEED * labelSize;
  return spans(minutePos, COLS).map(([u0, u1]) => ({ u0, v0: -bleed, u1, v1: ROWS + bleed }));
}

function crossings() {
  return hourBands().flatMap(({ v0, v1 }) =>
    minuteBands().map(({ u0, u1 }) => ({ u0, v0, u1, v1 })));
}

function makeBlur(g) {
  g.clear();
  if (BLUR_SIZE === 0) return;
  const extra = maxSwell() * cellH + 2 * labelSize;
  const top = max(0, floor(gridY - extra));
  const high = min(height, ceil(gridY + gridH + extra)) - top;
  const dens = pixelDensity();
  let picture = plainCanvas(width, high);
  picture.getContext('2d').drawImage(drawingContext.canvas,
    0, top * dens, width * dens, high * dens, 0, 0, width, high);

  const copies = 3;
  for (let i = 1; i <= copies; i++) {
    const distance = BLUR_SIZE * labelSize / pow(2, copies - i);
    picture = blurred(picture, distance);
    const layer = plainCanvas(width, high);
    layer.getContext('2d').drawImage(picture, 0, 0);
    const from = lerp(SHARP, BLURRED, pow((i - 1) / copies, 2));
    const to = lerp(SHARP, BLURRED, pow(i / copies, 2));
    cutFocus(layer, top, from, to);
    g.drawingContext.drawImage(layer, 0, top);
  }
}

function blurred(picture, distance) {
  const result = plainCanvas(picture.width, picture.height);
  const ctx = result.getContext('2d');
  if (ctx.filter === undefined) {
    return smeared(smeared(picture, distance, 0), 0, distance);
  }
  ctx.filter = `blur(${0.7 * distance}px)`;
  ctx.drawImage(picture, 0, 0);
  return result;
}

function smeared(picture, dx, dy) {
  const result = plainCanvas(picture.width, picture.height);
  const ctx = result.getContext('2d');
  ctx.drawImage(picture, -dx, -dy);
  ctx.globalAlpha = 2 / 3;
  ctx.drawImage(picture, 0, 0);
  ctx.globalAlpha = 1 / 4;
  ctx.drawImage(picture, dx, dy);
  return result;
}

function plainCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function cutFocus(layer, top, from, to) {
  const ctx = layer.getContext('2d');
  ctx.globalCompositeOperation = 'destination-out';
  const nowCell = cellBox(goal);
  for (const { u0, v0, u1, v1 } of crossings()) {
    const a = warp(u0, v0);
    const b = warp(u1, v1);
    const gradient = ctx.createRadialGradient(0, 0, from, 0, 0, to);
    gradient.addColorStop(0, `rgba(0, 0, 0, ${(u1 - u0) * (v1 - v0)})`);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2 - top);
    ctx.scale(nowCell.w / 2, nowCell.h / 2);
    ctx.fillStyle = gradient;
    ctx.fillRect(-to, -to, 2 * to, 2 * to);
    ctx.restore();
  }
}

function drawSeconds(s) {
  const jumping = cameFrom && s < JUMP_SECONDS;
  const progress = jumping ? s / JUMP_SECONDS : 1;
  const jump = bounce(progress);
  const fullness = constrain((1 - progress) / (1 - FIRST_BOUNCE), 0, 1);
  const fullSize = DISC_SIZE * labelSize;
  const softness = DISC_SOFT_EDGE * labelSize;

  push();
  noStroke();
  for (const band of minuteBands()) {
    const rest = beyondBand(band, 0, DISC_GAP * labelSize + fullSize / 2);
    const x = rest.x;
    const y = rest.y - jump * JUMP_HEIGHT * labelSize;
    const size = fullSize * (band.u1 - band.u0) * (1 + jump * JUMP_GROWTH);
    const disc = () => circle(x, y, size);
    const part = () => arc(x, y, size, size, -HALF_PI, -HALF_PI + TWO_PI * s / 60, PIE);
    drawSoftly(window, DISC_REST, softness, disc);
    if (s > 0) drawSoftly(window, DISC_INK, softness, part);
    if (jumping) drawSoftly(window, faded(DISC_INK, fullness), softness, disc);
  }
  pop();
}

function beyondBand({ u0, u1 }, end, distance) {
  const middle = (v) => {
    const left = warp(u0, v);
    const right = warp(u1, v);
    return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  };
  const tip = middle(end);
  const inside = middle(end === 0 ? 0.5 : ROWS - 0.5);
  const lean = (tip.x - inside.x) / abs(tip.y - inside.y);
  return { x: tip.x + lean * distance, y: tip.y + (end === 0 ? -distance : distance) };
}

function bounce(t) {
  let start = 0;
  for (const part of [1, 1 / 2, 1 / 4]) {
    const length = FIRST_BOUNCE * part;
    const q = (t - start) / length;
    if (q < 1) return 4 * q * (1 - q) * part * part;
    start += length;
  }
  return 0;
}

function drawSky() {
  const fullSize = SKY_SIZE * labelSize;
  const softness = SKY_SOFT_EDGE * labelSize;

  push();
  noStroke();
  for (const band of minuteBands()) {
    const { x, y } = beyondBand(band, ROWS, SKY_GAP * labelSize + fullSize / 2);
    const size = fullSize * (band.u1 - band.u0);
    const old = glide < 1 && abs(band.u0 - cameFrom.col) < abs(band.u0 - goal.col);
    if ((old ? cameFrom : goal).pm) {
      drawSoftly(window, MOON_INK, softness, () => moon(x, y, size));
    } else {
      drawSoftly(window, SUN_INK, softness, () => sun(x, y, size));
    }
  }
  pop();
}

function sun(x, y, size) {
  circle(x, y, 0.54 * size);
  const thick = 0.09 * size;
  for (let i = 0; i < 8; i++) {
    push();
    translate(x, y);
    rotate(i * QUARTER_PI);
    rect(-thick / 2, -size / 2, thick, 0.15 * size, thick / 2);
    pop();
  }
}

function moon(x, y, size) {
  const r = 0.44 * size;
  const cover = 0.82 * r;
  const away = 0.5 * r;
  const direction = -0.6;
  const tip = acos((r * r + away * away - cover * cover) / (2 * r * away));
  const coverTip = PI - acos((cover * cover + away * away - r * r) / (2 * cover * away));
  const addArc = (cx, cy, radius, from, to) => {
    for (let i = 0; i <= 40; i++) {
      const a = direction + lerp(from, to, i / 40);
      vertex(cx + radius * cos(a), cy + radius * sin(a));
    }
  };
  beginShape();
  addArc(x, y, r, tip, TWO_PI - tip);
  addArc(x + away * cos(direction), y + away * sin(direction), cover, TWO_PI - coverTip, coverTip);
  endShape(CLOSE);
}

function moveBands(target) {
  if (target.row !== goal.row || target.col !== goal.col || target.pm !== goal.pm) {
    cameFrom = goal;
    oldLabels = goalLabels;
    goal = target;
    goalLabels = labelsAround(goal);
    glide = 0;
    glideStart = millis();
  }
  if (glide < 1) {
    const t = min((millis() - glideStart) / GLIDE_MS, 1);
    glide = t < 1 ? (1 - cos(PI * t)) / 2 : 1;
    hourPos = onRing(cameFrom.row, goal.row, ROWS, glide);
    minutePos = onRing(cameFrom.col, goal.col, COLS, glide);
  }
}

function onRing(from, to, n, t) {
  let gap = (((to - from) % n) + n) % n;
  if (gap > n / 2) gap -= n;
  return (((from + gap * t) % n) + n) % n;
}

function drawMatrix(g) {
  g.background(PAPER);
  g.noStroke();

  drawBands(bandLayer);
  g.image(bandLayer, 0, 0);

  const nudge = setLabelStyle(g);
  for (let row = 0; row < ROWS; row++) {
    setRowInk(g, row, 1);
    for (let col = 0; col < COLS; col++) {
      const current = row === goal.row && col === goal.col;
      const label = nf(row + 1, 2) + (current ? ' ' : ':') + nf(col, 2);
      drawLabel(g, row * COLS + col, label, nudge);
    }
  }
  g.blendMode(BLEND);
}

function drawBands(g) {
  g.clear();
  g.noStroke();
  g.blendMode(MULTIPLY);
  const softness = SOFT_EDGE * labelSize;
  for (const band of hourBands()) drawSoftly(g, HOUR_INK, softness, () => drawArea(g, band));
  for (const band of minuteBands()) drawSoftly(g, MINUTE_INK, softness, () => drawArea(g, band));
}

function setRowInk(g, row, opacity) {
  let white = row === goal.row ? glide : 0;
  if (glide < 1 && row === cameFrom.row) white += 1 - glide;
  g.blendMode(white > 0 ? BLEND : MULTIPLY);
  g.fill(faded(lerpColor(color(TEXT_INK), color(BAND_TEXT), white), opacity));
}

function faded(ink, opacity) {
  const c = color(ink);
  c.setAlpha(255 * opacity);
  return c;
}

function drawColon(s) {
  const wave = constrain(1.5 + 2 * cos(TWO_PI * s / BLINK_SECONDS), 0, 1);
  push();
  noStroke();
  const nudge = setLabelStyle(window);
  setRowInk(window, goal.row, lerp(BLINK_LOW, 1, wave));
  drawLabel(window, goal.row * COLS + goal.col, ':', nudge);
  pop();
}

function setLabelStyle(g) {
  g.textFont('ClockFont,Menlo,Consolas,monospace');
  g.textStyle(BOLD);
  g.textAlign(CENTER, CENTER);
  return inkCentring(g);
}

function drawLabel(g, i, txt, nudge) {
  const snap = (value, steps) => (glide < 1 ? round(value * steps) / steps : value);
  const tilt = 0.0005;
  const { x, y, size, angle, opacity } = labelNow(i);
  const ts = snap(size, 4) * FONT_SCALE;
  g.textSize(ts);
  g.push();
  g.translate(snap(x, 2), snap(y, 2));
  g.rotate(snap(angle, 57) + tilt);
  g.drawingContext.globalAlpha = opacity;
  g.text(txt, 0, nudge * ts);
  g.pop();
}

function inkCentring(g) {
  g.textSize(200);
  const m = g.drawingContext.measureText('0123456789:');
  return (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 / 200;
}

function layout() {
  const symbols = max(DISC_SIZE * (1 + JUMP_GROWTH) + DISC_GAP + JUMP_HEIGHT, SKY_SIZE + SKY_GAP);
  const above = PAD + maxSwell() * ROW_RATIO + symbols;
  const across = COLS * COL_RATIO + 2 * PAD;
  const down = ROWS * ROW_RATIO + 2 * above;
  const s = min(windowWidth / across, windowHeight / down);
  cellW = max(floor(s * COL_RATIO), ceil(MIN_LABEL * COL_RATIO));
  labelSize = cellW / COL_RATIO;
  cellH = floor(labelSize * ROW_RATIO);
  const gridW = COLS * cellW;
  gridH = ROWS * cellH;

  const w = max(windowWidth, ceil(gridW + 2 * PAD * labelSize));
  const h = max(windowHeight, ceil(gridH + 2 * above * labelSize));
  gridX = floor((w - gridW) / 2);
  gridY = floor((h - gridH) / 2);
  document.body.style.overflowX = w > windowWidth ? 'auto' : 'hidden';
  document.body.style.overflowY = h > windowHeight ? 'auto' : 'hidden';
  return { w, h };
}

function scrollToNow() {
  if (width <= windowWidth) return;
  window.scrollTo({ left: max(0, cellBox(goal).x - windowWidth / 2) });
}

function currentTime() {
  if (timeOverride === null) {
    let h, m, s, ms;
    do {
      s = second();
      h = hour();
      m = minute();
      ms = new Date().getMilliseconds();
    } while (second() !== s);
    return { h, m, s: s + ms / 1000 };
  }
  let secs = timeOverride;
  if (overrideRuns) secs += millis() / 1000;
  secs %= 24 * 60 * 60;
  return { h: floor(secs / 3600), m: floor(secs / 60) % 60, s: secs % 60 };
}

function cellFor(t) {
  const h12 = t.h % 12 || 12;
  return { row: h12 - 1, col: t.m, pm: t.h >= 12 };
}

function onMinuteChange(t) {
  const minuteOfDay = t.h * 60 + t.m;
  if (minuteOfDay === lastMinute) return;
  lastMinute = minuteOfDay;
  console.log(t.m);
  scrollToNow();

  const now = `${nf(goal.row + 1, 2)}:${nf(goal.col, 2)}`;
  const [symbol, half] = goal.pm ? ['moon', 'p.m.'] : ['sun', 'a.m.'];
  describe(`A 12 by 60 grid of every clock time from 01:00 to 12:59. A pink band marks the
    current hour row and a yellow band the current minute column; where they cross, in orange,
    it reads ${now}, and everything around it is magnified. A sky-blue disc above the minute
    column fills up once a minute to show the seconds, and a ${symbol} below it stands for ${half}`);
}

function readTimeOverride() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('t')) return;
  const raw = params.get('t');
  const parts = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/) || [];
  const [h, m, s] = parts.slice(1).map((part) => int(part || '0'));
  if (h <= 23 && m <= 59 && s <= 59) {
    timeOverride = h * 3600 + m * 60 + s;
    overrideRuns = params.has('run');
  } else {
    console.warn(`Ignoring ?t=${raw} (expected HH:MM or HH:MM:SS, 24-hour); showing the real time.`);
  }
}
