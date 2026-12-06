const PALETTE = [
  '#C8177B', // Fucsia colombiano
  '#57CFFA', // Azul cielo
  '#FECF31', // Amarillo vivo
  '#FF6B35', // Naranja festivo
  '#6E9E3B', // Verde hoja
  '#9B5DE5', // Violeta
  '#E63946', // Rojo coral
  '#2EC4B6', // Turquesa
  '#3D342E'  // Carbón
];

const state = {
  color: PALETTE[0],
  size: 5,
  eraser: false,
  drawing: false,
  lastX: 0,
  lastY: 0,
  matchStruck: false,
  candleLit: false,
  dedication: '',
  strokes: [], // trazos del dibujo, para armar un enlace corto
  to: '',
  from: '',
  signature: [], // trazos de la firma
  stickers: [], // [{ i: número de sticker, x, y, s: tamaño }] en coordenadas de la vela
  selected: -1, // sticker que se está editando (-1 = ninguno)
  stickerDrag: null
};

// Los 5 stickers: reemplaza estos archivos por tus ilustraciones (mismo nombre)
const STICKER_SRC = [
  'assets/stickers/flor.png',
  'assets/stickers/estrella.png',
  'assets/stickers/campana.png',
  'assets/stickers/planta.png',
  'assets/stickers/corazon.png'
];
const stickerImgs = STICKER_SRC.map(src => {
  const im = new Image();
  im.onload = () => renderAllCandles();
  im.src = src;
  return im;
});

const appShell = document.getElementById('app-shell');
const halo = document.getElementById('light-halo');

const screens = {
  1: document.getElementById('screen-1'),
  2: document.getElementById('screen-2'),
  3: document.getElementById('screen-3'),
  4: document.getElementById('screen-4'),
  5: document.getElementById('screen-5')
};

const DPR = Math.max(2, window.devicePixelRatio || 2);
const LOGICAL_W = 240;
const LOGICAL_H = 520;

function setupHiDPICanvas(canvas) {
  canvas.width = LOGICAL_W * DPR;
  canvas.height = LOGICAL_H * DPR;
}

const candleCanvas = document.getElementById('candle-canvas');
const candleLitCanvas = document.getElementById('candle-lit-canvas');
const candleFinalCanvas = document.getElementById('candle-final-canvas');

[candleCanvas, candleLitCanvas, candleFinalCanvas].forEach(setupHiDPICanvas);

const paintLayer = document.createElement('canvas');
paintLayer.width = LOGICAL_W * DPR;
paintLayer.height = LOGICAL_H * DPR;
const paintCtx = paintLayer.getContext('2d');
paintCtx.scale(DPR, DPR);

/* ---------- Luz: halo que sigue a la cerilla y se expande al encender ---------- */

function setHalo(x, y, r, opacity) {
  halo.style.left = x + 'px';
  halo.style.top = y + 'px';
  halo.style.width = halo.style.height = (r * 2) + 'px';
  halo.style.opacity = opacity;
}

function toShell(clientX, clientY) {
  const s = appShell.getBoundingClientRect();
  return { x: clientX - s.left, y: clientY - s.top };
}

// La luz nace en la mecha, crece hasta cubrir toda la pantalla y se desvanece
function expandHalo(x, y) {
  const s = appShell.getBoundingClientRect();
  const maxR = Math.hypot(s.width, s.height);
  const startR = 80;
  const t0 = performance.now();
  const dur = 3000;

  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const ease = 1 - Math.pow(1 - k, 3);
    const opacity = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
    setHalo(x, y, startR + (maxR - startR) * ease, opacity);
    if (k < 1) requestAnimationFrame(step);
    else setHalo(x, y, maxR, 0);
  };
  requestAnimationFrame(step);
}

function showScreen(num) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[num].classList.add('active');
  appShell.dataset.screen = String(num);

  // Noche azul en las pantallas 1, 2 y 3; al encender la vela el fondo se aclara
  appShell.classList.remove('night-mode', 'lit-glow');
  if (num === 1 || num === 2 || (num === 3 && !state.candleLit)) {
    appShell.classList.add('night-mode');
  } else if (num === 3) {
    appShell.classList.add('lit-glow');
  }
  if (num !== 3) setHalo(0, 0, 0, 0);
  if (num !== 2 && typeof toggleTray === 'function') toggleTray(false);
}

/**
 * Elimina fondos negros/blancos sólidos y recorta márgenes vacíos en HD.
 * En las guirnaldas (.garland) conserva el ancho completo para no cortar bordes.
 */
function processAssetImage(imgElement) {
  const run = () => {
    if (imgElement.dataset.processed === imgElement.src) return;
    const w = imgElement.naturalWidth;
    const h = imgElement.naturalHeight;
    if (!w || !h) return;

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    x.drawImage(imgElement, 0, 0);

    const imgData = x.getImageData(0, 0, w, h);
    const d = imgData.data;

    const r0 = d[0], g0 = d[1], b0 = d[2], a0 = d[3];
    const hasSolidBg = a0 >= 240;
    const isBlackBg = hasSolidBg && r0 < 30 && g0 < 30 && b0 < 30;
    const isWhiteBg = hasSolidBg && r0 > 235 && g0 > 235 && b0 > 235;

    let minX = w, minY = h, maxX = 0, maxY = 0;
    let foundPixels = false;

    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const i = (py * w + px) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];

        if (isBlackBg && r < 32 && g < 32 && b < 32) {
          d[i + 3] = 0;
        } else if (isWhiteBg && r > 235 && g > 235 && b > 235) {
          d[i + 3] = 0;
        }

        if (d[i + 3] > 20) {
          foundPixels = true;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }

    if (!foundPixels) return;
    x.putImageData(imgData, 0, 0);

    const isGarland = imgElement.classList.contains('garland');
    const pad = 4;
    const cropX = isGarland ? 0 : Math.max(0, minX - pad);
    const cropY = Math.max(0, minY - pad);
    const cropW = isGarland ? w : Math.min(w - cropX, maxX - minX + pad * 2);
    const cropH = Math.min(h - cropY, maxY - minY + pad * 2);

    const out = document.createElement('canvas');
    out.width = cropW;
    out.height = cropH;
    out.getContext('2d').drawImage(c, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    const resultUrl = out.toDataURL('image/png');
    imgElement.dataset.processed = resultUrl;
    imgElement.src = resultUrl;
  };

  if (imgElement.complete && imgElement.naturalWidth > 0) {
    run();
  }
  imgElement.addEventListener('load', run);
}

function traceCandleBody(context) {
  context.beginPath();
  context.moveTo(78, 95);
  context.quadraticCurveTo(120, 91, 162, 95);
  context.bezierCurveTo(165, 220, 168, 360, 166, 488);
  context.quadraticCurveTo(120, 498, 74, 488);
  context.bezierCurveTo(72, 360, 75, 220, 78, 95);
  context.closePath();
}

const MAX_STICKERS = 10;

function stickerBox(st) {
  const img = stickerImgs[st.i];
  const r = img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 1;
  const w = r >= 1 ? st.s : st.s * r;
  const h = r >= 1 ? st.s / r : st.s;
  return { x: st.x - w / 2, y: st.y - h / 2, w, h };
}

function drawSticker(ctx) {
  state.stickers.forEach(st => {
    const img = stickerImgs[st.i];
    if (!img || !img.complete || !img.naturalWidth) return;
    const b = stickerBox(st);
    ctx.drawImage(img, b.x, b.y, b.w, b.h);
  });
}

function renderAllCandles() {
  [candleCanvas, candleLitCanvas, candleFinalCanvas].forEach(c => { if (c) renderCandle(c); });
}

function renderCandle(targetCanvas) {
  const tCtx = targetCanvas.getContext('2d');
  tCtx.save();
  tCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
  tCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

  tCtx.strokeStyle = '#3B332E';
  tCtx.lineWidth = 3;
  tCtx.lineCap = 'round';
  tCtx.beginPath();
  tCtx.moveTo(120, 93);
  tCtx.lineTo(120, 68);
  tCtx.stroke();

  tCtx.save();
  traceCandleBody(tCtx);
  tCtx.fillStyle = '#F7EFE0';
  tCtx.fill();
  tCtx.clip();

  tCtx.drawImage(paintLayer, 0, 0, LOGICAL_W, LOGICAL_H);
  drawSticker(tCtx);
  tCtx.restore();

  if (state.stickers[state.selected] && targetCanvas === candleCanvas) {
    const b = stickerBox(state.stickers[state.selected]);
    tCtx.save();
    tCtx.setLineDash([6, 5]);
    tCtx.strokeStyle = 'rgba(200, 23, 123, 0.85)';
    tCtx.lineWidth = 1.6;
    tCtx.strokeRect(b.x, b.y, b.w, b.h);
    tCtx.restore();
  }

  traceCandleBody(tCtx);
  tCtx.strokeStyle = '#3B332E';
  tCtx.lineWidth = 3.2;
  tCtx.stroke();
  tCtx.restore();
}

function initPalette() {
  const container = document.getElementById('palette-list');
  PALETTE.forEach((hex, idx) => {
    const btn = document.createElement('button');
    btn.className = 'swatch-btn' + (idx === 0 ? ' active' : '');
    btn.setAttribute('aria-label', `Color ${idx + 1}`);
    btn.innerHTML = `
      <span class="swatch-fill" style="background:${hex}"></span>
      <img src="assets/circulo-paleta.png" alt="" />
    `;
    btn.addEventListener('click', () => {
      state.color = hex;
      state.eraser = false;
      document.querySelectorAll('.swatch-btn').forEach(b => b.classList.remove('active'));
      document.getElementById('btn-eraser').classList.remove('active');
      btn.classList.add('active');
    });
    container.appendChild(btn);
  });
}

function drawCrayonSegment(x0, y0, x1, y1) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / 1.2));

  if (state.eraser) {
    paintCtx.save();
    paintCtx.globalCompositeOperation = 'destination-out';
    paintCtx.lineCap = 'round';
    paintCtx.lineWidth = state.size * 2.2;
    paintCtx.beginPath();
    paintCtx.moveTo(x0, y0);
    paintCtx.lineTo(x1, y1);
    paintCtx.stroke();
    paintCtx.restore();
    return;
  }

  paintCtx.fillStyle = state.color;
  const radius = state.size * 0.55;
  const grains = Math.ceil(state.size * 2.6);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;

    for (let g = 0; g < grains; g++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      const gx = cx + Math.cos(angle) * r;
      const gy = cy + Math.sin(angle) * r;
      const dotSize = 0.75 + Math.random() * 1.25;
      paintCtx.globalAlpha = 0.38 + Math.random() * 0.55;
      paintCtx.fillRect(gx, gy, dotSize, dotSize);
    }
  }
  paintCtx.globalAlpha = 1;
}

function getCanvasCoords(e) {
  const rect = candleCanvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
    y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H
  };
}

candleCanvas.addEventListener('pointerdown', (e) => {
  candleCanvas.setPointerCapture(e.pointerId);
  const pos = getCanvasCoords(e);

  // Si se toca un sticker (el de más arriba), se abre su menú y se puede mover; si no, se dibuja
  for (let k = state.stickers.length - 1; k >= 0; k--) {
    const st = state.stickers[k];
    const b = stickerBox(st);
    const pad = 6;
    if (pos.x >= b.x - pad && pos.x <= b.x + b.w + pad && pos.y >= b.y - pad && pos.y <= b.y + b.h + pad) {
      state.selected = k;
      state.stickerDrag = { dx: pos.x - st.x, dy: pos.y - st.y };
      toggleTray(true);
      updateTrayUI();
      renderCandle(candleCanvas);
      return;
    }
  }

  state.drawing = true;
  state.lastX = pos.x;
  state.lastY = pos.y;
  state.strokes.push({ c: state.eraser ? 255 : PALETTE.indexOf(state.color), s: state.size, p: [[pos.x, pos.y]] });
  drawCrayonSegment(pos.x, pos.y, pos.x, pos.y);
  renderCandle(candleCanvas);
});

candleCanvas.addEventListener('pointermove', (e) => {
  if (state.stickerDrag) {
    const pos = getCanvasCoords(e);
    const st = state.stickers[state.selected];
    if (!st) { state.stickerDrag = null; return; }
    st.x = Math.max(84, Math.min(156, pos.x - state.stickerDrag.dx));
    st.y = Math.max(105, Math.min(480, pos.y - state.stickerDrag.dy));
    renderCandle(candleCanvas);
    return;
  }
  if (!state.drawing) return;
  const pos = getCanvasCoords(e);
  const cur = state.strokes[state.strokes.length - 1];
  if (cur) {
    const lp = cur.p[cur.p.length - 1];
    if (Math.hypot(pos.x - lp[0], pos.y - lp[1]) >= 2.5) cur.p.push([pos.x, pos.y]);
  }
  drawCrayonSegment(state.lastX, state.lastY, pos.x, pos.y);
  state.lastX = pos.x;
  state.lastY = pos.y;
  renderCandle(candleCanvas);
});

function endStroke() {
  if (state.stickerDrag) { state.stickerDrag = null; return; }
  state.drawing = false;
  const cur = state.strokes[state.strokes.length - 1];
  if (cur && cur.p.length > 1) {
    const last = cur.p[cur.p.length - 1];
    if (last[0] !== state.lastX || last[1] !== state.lastY) cur.p.push([state.lastX, state.lastY]);
  }
}
candleCanvas.addEventListener('pointerup', endStroke);
candleCanvas.addEventListener('pointercancel', endStroke);

document.querySelectorAll('.size-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    state.size = Number(btn.dataset.size);
    state.eraser = false;
    document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('btn-eraser').classList.remove('active');
    btn.classList.add('active');
  });
});

document.getElementById('btn-eraser').addEventListener('click', () => {
  state.eraser = true;
  document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('btn-eraser').classList.add('active');
});

function initMatchInteraction() {
  const matchEl = document.getElementById('draggable-match');
  const matchImg = document.getElementById('match-img');
  const boxEl = document.getElementById('matchbox-target');
  const flameEl = document.getElementById('flame-overlay');
  const glowEl = document.getElementById('candle-glow');
  const nextBtn = document.getElementById('btn-to-note');
  const hintEl = document.getElementById('light-hint');

  let dragging = false;
  let startX = 0, startY = 0;
  let haloRaf = 0;

  // Punto de la llama de la cerilla (la llama ocupa la parte alta de la imagen)
  const flamePoint = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height * 0.2 });

  // Mientras la cerilla arde, un halo cálido la sigue y parpadea
  function haloLoop(t) {
    if (!state.matchStruck || state.candleLit) return;
    const f = flamePoint(matchEl.getBoundingClientRect());
    const p = toShell(f.x, f.y);
    const radius = 72 + 6 * Math.sin(t / 70) + 4 * Math.sin(t / 31 + 1);
    const opacity = 0.9 + 0.1 * Math.sin(t / 53);
    setHalo(p.x, p.y, radius, opacity);
    haloRaf = requestAnimationFrame(haloLoop);
  }

  function lightCandle(wick, scale) {
    state.candleLit = true;
    cancelAnimationFrame(haloRaf);

    // La luz nace en la llama de la vela y se expande por toda la pantalla
    const origin = toShell(wick.x, wick.y - 24 * scale);
    expandHalo(origin.x, origin.y);
    burstConfetti(origin.x, origin.y);

    appShell.classList.remove('night-mode');
    appShell.classList.add('lit-glow');

    // Llama y resplandor aparecen con un fundido
    flameEl.classList.remove('hidden');
    glowEl.classList.remove('hidden');
    void flameEl.offsetWidth; // fuerza el reflow para que corra la transición
    flameEl.classList.add('on');
    glowEl.classList.add('on');

    matchEl.classList.add('spent');
    nextBtn.disabled = false;
    nextBtn.classList.remove('locked');
    hintEl.textContent = '¡Tu velita ya está encendida!';
  }

  matchEl.addEventListener('pointerdown', (e) => {
    matchEl.setPointerCapture(e.pointerId);
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
  });

  matchEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    matchEl.style.transform = `translate(${dx}px, ${dy}px) rotate(-14deg)`;

    const mRect = matchEl.getBoundingClientRect();
    const bRect = boxEl.getBoundingClientRect();

    const overlapBox = !(
      mRect.right < bRect.left ||
      mRect.left > bRect.right ||
      mRect.bottom < bRect.top ||
      mRect.top > bRect.bottom
    );

    if (overlapBox && !state.matchStruck) {
      state.matchStruck = true;
      matchEl.classList.add('struck');
      matchImg.dataset.processed = '';
      matchImg.src = 'assets/cerilla-encendida.png';
      boxEl.classList.add('struck');
      hintEl.textContent = '¡Cerilla encendida! Ahora acércala a la mecha de tu vela';
      haloRaf = requestAnimationFrame(haloLoop);
    }

    if (state.matchStruck && !state.candleLit) {
      const cr = candleLitCanvas.getBoundingClientRect();
      const scale = cr.height / LOGICAL_H;
      const wick = { x: cr.left + cr.width / 2, y: cr.top + 68 * scale }; // punta de la mecha
      const f = flamePoint(mRect);

      if (Math.hypot(f.x - wick.x, f.y - wick.y) < 48) {
        lightCandle(wick, scale);
      }
    }
  });

  const endDrag = () => {
    dragging = false;
    matchEl.style.transition = 'transform 0.25s ease, opacity 1.4s ease 0.5s, background 0.8s ease';
    matchEl.style.transform = 'translate(0, 0)';
    setTimeout(() => { matchEl.style.transition = ''; }, 260);
  };

  matchEl.addEventListener('pointerup', endDrag);
  matchEl.addEventListener('pointercancel', endDrag);
}

/* ---------- Enlace corto: trazos + texto, comprimidos ---------- */

const DEFAULT_TEXT = 'Que esta luz ilumine todos tus deseos en este Día de las Velitas.';

function pushVarint(out, n) { while (n >= 128) { out.push((n & 127) | 128); n >>>= 7; } out.push(n); }
function pushZigzag(out, n) { pushVarint(out, n < 0 ? (-n * 2 - 1) : n * 2); }

function toB64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(str) {
  const b = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
async function streamBytes(bytes, stream) {
  const w = stream.writable.getWriter(); w.write(bytes); w.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

function pushString(out, str) {
  const b = new TextEncoder().encode(str);
  pushVarint(out, b.length);
  for (let i = 0; i < b.length; i++) out.push(b[i]);
}

// Simplifica un trazo quitando los puntos que casi no cambian la forma (Ramer–Douglas–Peucker)
function simplifyPoints(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) { keep[idx] = true; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

function pushPoints(out, pts, maxX, maxY) {
  pushVarint(out, pts.length);
  let px = 0, py = 0;
  pts.forEach(([x, y], i) => {
    const qx = Math.max(0, Math.min(maxX, Math.round(x)));
    const qy = Math.max(0, Math.min(maxY, Math.round(y)));
    if (i === 0) { pushVarint(out, qx); pushVarint(out, qy); }
    else { pushZigzag(out, qx - px); pushZigzag(out, qy - py); }
    px = qx; py = qy;
  });
}

const SIZES = [5, 11, 18];
const GRID = 2; // los puntos se guardan en una cuadrícula de 2 px: el crayón es grueso y no se nota

function pushPointsGrid(out, pts, maxX, maxY) {
  const q = pts.map(([x, y]) => [Math.max(0, Math.min(maxX, Math.round(x / GRID))), Math.max(0, Math.min(maxY, Math.round(y / GRID)))]);
  // quita puntos repetidos tras la cuadrícula
  const u = q.filter((p, i) => i === 0 || p[0] !== q[i - 1][0] || p[1] !== q[i - 1][1]);
  pushVarint(out, u.length);
  let px = 0, py = 0;
  u.forEach(([x, y], i) => {
    if (i === 0) { pushVarint(out, x); pushVarint(out, y); }
    else { pushZigzag(out, x - px); pushZigzag(out, y - py); }
    px = x; py = y;
  });
}

function packCard() {
  const strokes = state.strokes.filter(s => s.p.length);
  const text = state.dedication.trim();
  const hasText = text !== '' && text !== DEFAULT_TEXT;
  const to = state.to.trim(), from = state.from.trim();
  const sig = state.signature.filter(p => p.length);
  const sts = state.stickers;

  // Primer byte: 64 + banderas (qué partes trae la carta). Las versiones anteriores empiezan en 1, 2 o 32.
  const flags = (hasText ? 1 : 0) | (to ? 2 : 0) | (from ? 4 : 0) | (sig.length ? 8 : 0) | (sts.length ? 16 : 0);
  const out = [64 + flags];

  pushVarint(out, strokes.length);
  strokes.forEach(s => {
    const si = Math.max(0, SIZES.indexOf(s.s));
    out.push(s.c === 255 ? 27 + si : Math.max(0, s.c) * 3 + si); // color y grosor en un solo byte
    pushPointsGrid(out, simplifyPoints(s.p, Math.max(2.4, s.s * 0.25)), Math.round(LOGICAL_W / GRID), Math.round(LOGICAL_H / GRID));
  });

  if (hasText) pushString(out, text);
  if (to) pushString(out, to);
  if (from) pushString(out, from);
  if (sig.length) {
    pushVarint(out, sig.length);
    sig.forEach(p => pushPointsGrid(out, simplifyPoints(p, 2.0), Math.round(SIG_W / GRID), Math.round(SIG_H / GRID)));
  }
  if (sts.length) {
    pushVarint(out, sts.length);
    sts.forEach(st => { out.push(st.i); pushVarint(out, Math.round(st.x / GRID)); pushVarint(out, Math.round(st.y / GRID)); pushVarint(out, Math.round(st.s / GRID)); });
  }
  return new Uint8Array(out);
}

function unpackCard(bytes) {
  let pos = 0;
  const readVarint = () => { let n = 0, sh = 0, b; do { b = bytes[pos++]; n |= (b & 127) << sh; sh += 7; } while (b & 128); return n >>> 0; };
  const readZigzag = () => { const v = readVarint(); return (v & 1) ? -((v + 1) / 2) : v / 2; };
  const readString = () => { const l = readVarint(); const s = new TextDecoder().decode(bytes.subarray(pos, pos + l)); pos += l; return s; };
  const readPoints = (k) => {
    const len = readVarint(); const p = []; let x = 0, y = 0;
    for (let i = 0; i < len; i++) {
      if (i === 0) { x = readVarint(); y = readVarint(); }
      else { x += readZigzag(); y += readZigzag(); }
      p.push([x * k, y * k]);
    }
    return p;
  };

  const first = bytes[pos++];
  const card = { strokes: [], text: DEFAULT_TEXT, to: '', from: '', signature: [], stickers: [] };

  if (first >= 32) { // formato actual (64+) y el anterior de un solo sticker (32 a 63)
    const flags = first >= 64 ? first - 64 : first - 32;
    const n = readVarint();
    for (let i = 0; i < n; i++) {
      const b = bytes[pos++];
      const eraser = b >= 27;
      const c = eraser ? 255 : Math.floor(b / 3);
      const s = SIZES[(eraser ? b - 27 : b % 3)];
      card.strokes.push({ c, s, p: readPoints(GRID) });
    }
    if (flags & 1) card.text = readString();
    if (flags & 2) card.to = readString();
    if (flags & 4) card.from = readString();
    if (flags & 8) { const ns = readVarint(); for (let i = 0; i < ns; i++) card.signature.push(readPoints(GRID)); }
    if (flags & 16) {
      const count = first >= 64 ? readVarint() : 1;
      for (let k = 0; k < count; k++) card.stickers.push({ i: bytes[pos++], x: readVarint() * GRID, y: readVarint() * GRID, s: readVarint() * GRID });
    }
    return card;
  }

  // Formatos anteriores (1 y 2): siguen abriendo
  if (first !== 1 && first !== 2) throw new Error('formato desconocido');
  const n = readVarint();
  for (let i = 0; i < n; i++) {
    const c = bytes[pos++], s = bytes[pos++];
    card.strokes.push({ c, s, p: readPoints(1) });
  }
  card.text = readString();
  if (first === 2) {
    card.to = readString();
    card.from = readString();
    const ns = readVarint();
    for (let i = 0; i < ns; i++) card.signature.push(readPoints(1));
    if (bytes[pos++] === 1) card.stickers.push({ i: readVarint(), x: readVarint(), y: readVarint(), s: readVarint() });
  }
  return card;
}

// Diccionario de español: ayuda a comprimir dedicatorias cortas (no cambiar: los enlaces ya enviados lo usan)
const DICT = new TextEncoder().encode(
  'que esta luz ilumine todos tus deseos en este Día de las Velitas Para mi abuela abuelo mamá papá hermano hermana tío tía primo prima amigo amiga ' +
  'con mucho cariño gracias por todo te quiero te extraño te amo amor familia siempre en mi corazón aunque estemos lejos desde Colombia felices fiestas ' +
  'feliz Navidad paz salud alegría esperanza unidos bendiciones que Dios te bendiga cuídate muy pronto nos vemos abrazo fuerte un beso grande ' +
  'pienso en ti hoy y todos los días por la familia por los que ya no están por los que están lejos que el año nuevo traiga cosas buenas ' +
  'gracias por cuidarme por enseñarme por estar ahí mi vida mi niña mi niño mi amor con todo mi amor los extraño mucho te mando esta velita'
);

/* ---------- Enlaces cortos con tu propio servidor ----------
   Pon aquí la dirección de tu API (ver carpeta backend). Ejemplo:
   url: 'https://marianamv.com/velitas-api/api.php'
   Si queda vacío, el enlace lleva todo el dibujo dentro (largo, pero funciona sin servidor). */
const CLOUD = {
  url: ''
};

const cloudOn = () => !!CLOUD.url;

async function saveCard(payload) {
  try {
    const res = await fetch(CLOUD.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ d: payload })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.id || null;
  } catch (_) { return null; }
}

async function loadCard(id) {
  const res = await fetch(`${CLOUD.url}${CLOUD.url.includes('?') ? '&' : '?'}id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error('carta no encontrada');
  const data = await res.json();
  if (!data.d) throw new Error('carta vacía');
  return data.d;
}

let lastShare = { payload: '', url: '' };

async function buildShareUrl() {
  const raw = packCard();
  // Se prueba sin comprimir ('r') y comprimido con diccionario ('d'); se usa lo más corto
  let best = { prefix: 'r', text: toB64Url(raw) };
  if (window.fflateLite) {
    const z = toB64Url(window.fflateLite.deflateSync(raw, { level: 9, dictionary: DICT }));
    if (z.length < best.text.length) best = { prefix: 'd', text: z };
  }
  const payload = best.prefix + best.text;
  if (payload === lastShare.payload) return lastShare.url; // la misma carta no se guarda dos veces

  const url = new URL(window.location.href.split('?')[0].split('#')[0]);
  url.search = '';
  url.hash = '';
  let link;
  const id = cloudOn() ? await saveCard(payload) : null;
  if (id) link = url.toString() + '?k=' + id;                     // enlace corto con servidor
  else link = url.toString() + '?' + best.prefix + '=' + best.text; // enlace con todo dentro

  lastShare = { payload, url: link };
  return link;
}

// Curva suave (Catmull-Rom) que pasa por los pocos puntos guardados, para que el trazo se vea natural
function smoothPath(p) {
  if (p.length < 3) return p;
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ]);
    }
  }
  return out;
}

function replayStrokes(strokes) {
  const saved = { color: state.color, size: state.size, eraser: state.eraser };
  paintCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  strokes.forEach(s => {
    state.eraser = s.c === 255;
    state.color = PALETTE[s.c] || PALETTE[0];
    state.size = s.s;
    const p = smoothPath(s.p);
    if (p.length === 1) drawCrayonSegment(p[0][0], p[0][1], p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) drawCrayonSegment(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]);
  });
  Object.assign(state, saved);
}

function showSharedCard(text) {
  state.dedication = text || '';
  appShell.classList.add('is-recipient');
  document.getElementById('share-actions').classList.add('hidden');
  document.getElementById('recipient-actions').classList.remove('hidden');
  document.getElementById('final-hint').textContent = 'Alguien encendió una velita para ti. Toca el sobre';
  showScreen(5);
}

function checkIncomingSharedCard() {
  const params = new URLSearchParams(window.location.search);

  // Enlaces nuevos: ?k=código (guardado en la nube) o ?c= / ?r= (todo dentro del enlace)
  const code = params.get('k');
  const inline = ['c', 'd', 'r'].map(k => params.get(k) ? k + params.get(k) : '').find(Boolean) || '';
  if (code || inline) {
    (async () => {
      const sub = document.querySelector('.home-sub');
      try {
        let payload = inline;
        if (code) {
          if (sub) sub.textContent = 'Abriendo tu carta…';
          payload = await loadCard(code);
        }
        let bytes = fromB64Url(payload.slice(1));
        if (payload[0] === 'd') {
          bytes = window.fflateLite.inflateSync(bytes, { dictionary: DICT });
        } else if (payload[0] === 'c') {
          bytes = window.fflateLite
            ? window.fflateLite.inflateSync(bytes)
            : await streamBytes(bytes, new DecompressionStream('deflate-raw'));
        }
        const card = unpackCard(bytes);
        replayStrokes(card.strokes);
        state.to = card.to;
        state.from = card.from;
        state.signature = card.signature;
        state.stickers = card.stickers.filter(st => stickerImgs[st.i]).slice(0, MAX_STICKERS);
        state.selected = -1;
        renderCandle(candleFinalCanvas);
        showSharedCard(card.text);
      } catch (err) {
        console.error('No se pudo abrir la carta:', err);
        if (sub) sub.textContent = 'No pudimos abrir esa carta. Pídele a quien te la envió que copie el enlace completo otra vez.';
      }
    })();
    return true;
  }

  // Enlaces anteriores (imagen incrustada), para que sigan abriendo
  const raw = params.get('v');
  if (!raw) return false;
  try {
    const parsed = JSON.parse(decodeURIComponent(atob(raw)));
    const img = new Image();
    img.onload = () => {
      paintCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      paintCtx.drawImage(img, 0, 0, LOGICAL_W, LOGICAL_H);
      renderCandle(candleFinalCanvas);
    };
    img.src = parsed.d;
    showSharedCard(parsed.t || '');
    return true;
  } catch (_) {
    return false;
  }
}

/* ---------- Stickers ---------- */

const trayEl = document.getElementById('sticker-tray');
const stickerBtn = document.getElementById('btn-sticker');

function toggleTray(open) {
  trayEl.classList.toggle('hidden', !open);
  stickerBtn.classList.toggle('active', open);
  stickerBtn.setAttribute('aria-expanded', String(open));
  if (!open && state.selected !== -1) { state.selected = -1; renderCandle(candleCanvas); }
  updateTrayUI();
}

function updateTrayUI() {
  const sel = state.selected !== -1;
  document.getElementById('sticker-controls').classList.toggle('hidden', !sel);
  const title = document.querySelector('.tray-title');
  title.textContent = state.stickers.length ? 'Toca un sticker de la vela para editarlo, o agrega otro' : 'Elige un sticker';
  title.classList.toggle('hidden', sel);
}

// Agrega un sticker nuevo (se pueden poner varios)
function chooseSticker(i) {
  if (state.stickers.length >= MAX_STICKERS) { showToast('Máximo ' + MAX_STICKERS + ' stickers'); return; }
  const n = state.stickers.length;
  state.stickers.push({ i, x: 120 + ((n % 3) - 1) * 18, y: 290 - (n % 4) * 26, s: 80 });
  state.selected = state.stickers.length - 1;
  updateTrayUI();
  renderCandle(candleCanvas);
}

function initStickers() {
  const box = document.getElementById('sticker-options');
  STICKER_SRC.forEach((src, i) => {
    const b = document.createElement('button');
    b.className = 'sticker-opt';
    b.setAttribute('aria-label', 'Sticker ' + (i + 1));
    const im = document.createElement('img');
    im.src = src; im.alt = '';
    b.appendChild(im);
    b.addEventListener('click', () => chooseSticker(i));
    box.appendChild(b);
  });
  stickerBtn.addEventListener('click', () => toggleTray(trayEl.classList.contains('hidden')));
  const resize = (f) => {
    const st = state.stickers[state.selected];
    if (!st) return;
    st.s = Math.max(36, Math.min(170, Math.round(st.s * f)));
    renderCandle(candleCanvas);
  };
  document.getElementById('sticker-smaller').addEventListener('click', () => resize(0.85));
  document.getElementById('sticker-bigger').addEventListener('click', () => resize(1.18));
  document.getElementById('sticker-ok').addEventListener('click', () => toggleTray(false)); // ✓ cierra el menú y deja los stickers fijos
  document.getElementById('sticker-remove').addEventListener('click', () => {
    if (state.selected === -1) return;
    state.stickers.splice(state.selected, 1);
    state.selected = -1;
    updateTrayUI(); renderCandle(candleCanvas);
  });
  updateTrayUI();
}

/* ---------- Firma dibujada ---------- */

const SIG_W = 300, SIG_H = 110;
const sigCanvas = document.getElementById('signature-canvas');
sigCanvas.width = SIG_W * DPR;
sigCanvas.height = SIG_H * DPR;

function drawSignature(canvas, strokes, color, lw) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const k = canvas.width / SIG_W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  strokes.forEach(p => {
    if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], lw / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length - 1; i++) {
      ctx.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    }
    const l = p[p.length - 1];
    ctx.lineTo(l[0], l[1]);
    ctx.stroke();
  });
}

(function initSignature() {
  let drawing = false;
  const sigPos = (e) => {
    const r = sigCanvas.getBoundingClientRect();
    return [Math.max(0, Math.min(SIG_W, Math.round((e.clientX - r.left) / r.width * SIG_W))),
            Math.max(0, Math.min(SIG_H, Math.round((e.clientY - r.top) / r.height * SIG_H)))];
  };
  const redraw = () => drawSignature(sigCanvas, state.signature, '#3B332E', 2.8);
  sigCanvas.addEventListener('pointerdown', (e) => {
    sigCanvas.setPointerCapture(e.pointerId);
    drawing = true;
    state.signature.push([sigPos(e)]);
    redraw();
  });
  sigCanvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const cur = state.signature[state.signature.length - 1];
    const p = sigPos(e), l = cur[cur.length - 1];
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 2) { cur.push(p); redraw(); }
  });
  const end = () => { drawing = false; };
  sigCanvas.addEventListener('pointerup', end);
  sigCanvas.addEventListener('pointercancel', end);
  document.getElementById('btn-clear-sig').addEventListener('click', () => { state.signature = []; redraw(); });
})();

document.getElementById('to-input').addEventListener('input', (e) => { state.to = e.target.value; });
document.getElementById('from-input').addEventListener('input', (e) => { state.from = e.target.value; });

/* ---------- Flecha para regresar ---------- */

const BACK_TO = { 2: 1, 3: 2, 4: 3, 5: 4 };
document.getElementById('btn-back').addEventListener('click', () => {
  const cur = Number(appShell.dataset.screen);
  const to = BACK_TO[cur];
  if (!to) return;
  if (cur === 3) resetLighting(); // al volver a decorar, hay que encender la vela de nuevo
  showScreen(to);
  if (to === 2) renderCandle(candleCanvas); // el dibujo y el sticker se conservan
});

document.getElementById('btn-start').addEventListener('click', () => showScreen(2));

document.getElementById('btn-to-light').addEventListener('click', () => {
  renderCandle(candleLitCanvas);
  showScreen(3);
});

document.getElementById('btn-to-note').addEventListener('click', () => showScreen(4));

const dedicationInput = document.getElementById('dedication-input');
const charCount = document.getElementById('char-count');
dedicationInput.addEventListener('input', () => {
  state.dedication = dedicationInput.value;
  charCount.textContent = `${state.dedication.length} / 320`;
});

document.getElementById('btn-to-share').addEventListener('click', () => {
  renderCandle(candleFinalCanvas);
  showScreen(5);
});

const modal = document.getElementById('letter-modal');
const envelopeImg = document.getElementById('envelope-closed-img');

document.getElementById('envelope-trigger').addEventListener('click', () => {
  envelopeImg.dataset.processed = '';
  envelopeImg.src = 'assets/sobre-abierto.png';
  fillLetter();
  modal.classList.remove('hidden');
});

function fillLetter() {
  document.getElementById('letter-modal-text').textContent = state.dedication.trim() || DEFAULT_TEXT;

  const toEl = document.getElementById('letter-to');
  const fromEl = document.getElementById('letter-from');
  const sigEl = document.getElementById('letter-signature');
  const signBox = document.getElementById('letter-sign');
  const to = state.to.trim(), from = state.from.trim();
  const sig = state.signature.filter(p => p.length);

  toEl.textContent = to ? 'Para: ' + to : '';
  toEl.classList.toggle('hidden', !to);
  fromEl.textContent = from ? 'De: ' + from : '';
  fromEl.classList.toggle('hidden', !from);
  sigEl.classList.toggle('hidden', !sig.length);
  signBox.classList.toggle('hidden', !from && !sig.length);
  if (sig.length) {
    sigEl.width = SIG_W * DPR;
    sigEl.height = SIG_H * DPR;
    drawSignature(sigEl, sig, '#3F2E1F', 2.6);
  }
}

function closeLetterModal() {
  modal.classList.add('hidden');
  envelopeImg.dataset.processed = '';
  envelopeImg.src = 'assets/sobre-cerrado.png';
}

document.getElementById('close-modal').addEventListener('click', closeLetterModal);
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeLetterModal();
});

const toast = document.getElementById('toast-msg');
function showToast(msg) {
  toast.textContent = msg;
  setTimeout(() => { toast.textContent = ''; }, 3000);
}

document.getElementById('btn-copy-link').addEventListener('click', async () => {
  const link = await buildShareUrl();
  await navigator.clipboard.writeText(link);
  showToast('¡Enlace copiado! Listo para enviar');
});

document.getElementById('btn-share').addEventListener('click', async () => {
  const link = await buildShareUrl();
  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Te encendí una velita',
        text: 'Abre el sobre para leer tu dedicatoria del Día de las Velitas:',
        url: link
      });
    } catch (_) {}
  } else {
    await navigator.clipboard.writeText(link);
    showToast('¡Enlace copiado al portapapeles!');
  }
});

function resetLighting() {
  state.matchStruck = false;
  state.candleLit = false;
  const matchEl = document.getElementById('draggable-match');
  matchEl.classList.remove('struck', 'spent');
  matchEl.style.transform = '';
  document.getElementById('matchbox-target').classList.remove('struck');
  const matchImg = document.getElementById('match-img');
  matchImg.dataset.processed = '';
  matchImg.src = 'assets/cerilla-apagada.png';

  const flameEl = document.getElementById('flame-overlay');
  const glowEl = document.getElementById('candle-glow');
  flameEl.classList.remove('on');
  glowEl.classList.remove('on');
  flameEl.classList.add('hidden');
  glowEl.classList.add('hidden');
  setHalo(0, 0, 0, 0);

  document.getElementById('light-hint').textContent =
    'Arrastra la cerilla sobre la caja para encenderla y acércala a la mecha';
  const nextBtn = document.getElementById('btn-to-note');
  nextBtn.disabled = true;
  nextBtn.classList.add('locked');
}

function resetApp() {
  window.history.replaceState({}, '', window.location.pathname);
  paintCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  state.strokes = [];
  state.to = ''; state.from = ''; state.signature = [];
  state.stickers = []; state.selected = -1;
  document.getElementById('to-input').value = '';
  document.getElementById('from-input').value = '';
  drawSignature(sigCanvas, [], '#3B332E', 2.8);
  appShell.classList.remove('is-recipient');
  updateTrayUI();
  renderCandle(candleCanvas);
  state.matchStruck = false;
  state.candleLit = false;
  state.dedication = '';
  dedicationInput.value = '';
  charCount.textContent = '0 / 320';

  resetLighting();
  document.getElementById('share-actions').classList.remove('hidden');
  document.getElementById('recipient-actions').classList.add('hidden');
  showScreen(1);
}

document.getElementById('btn-restart').addEventListener('click', resetApp);
document.getElementById('btn-make-own').addEventListener('click', resetApp);

/* ---------- Atmósfera colombiana ---------- */

const FOLK = ['#FECF31', '#57CFFA', '#C8177B', '#FF6B35', '#6E9E3B'];
const rand = (a, b) => a + Math.random() * (b - a);

// Luciérnagas que flotan en la noche de la pantalla de la cerilla
function buildFireflies() {
  const el = document.getElementById('fireflies');
  const colors = ['#FECF31', '#FECF31', '#FECF31', '#57CFFA', '#C8177B'];
  for (let i = 0; i < 16; i++) {
    const f = document.createElement('span');
    f.className = 'firefly';
    f.style.left = rand(4, 96) + '%';
    f.style.top = rand(6, 94) + '%';
    f.style.setProperty('--s', rand(4, 7) + 'px');
    f.style.setProperty('--c', colors[i % colors.length]);
    f.style.setProperty('--dx', rand(-60, 60) + 'px');
    f.style.setProperty('--dy', rand(-70, 40) + 'px');
    f.style.setProperty('--t', rand(6, 11) + 's');
    f.style.setProperty('--dl', (-rand(0, 8)) + 's');
    el.appendChild(f);
  }
}

// Generador pseudoaleatorio con semilla: la composición es siempre la misma
function seeded(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Estrellas del cielo del inicio
const STAR_SHAPES = {
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.4l2.8 6.4 6.9.7-5.2 4.6 1.5 6.8L12 17.3 6 20.9l1.5-6.8L2.3 9.5l6.9-.7z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  flake: '<svg viewBox="0 0 24 24"><path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 1.5C12.9 8.1 15.9 11.1 22.5 12 15.9 12.9 12.9 15.9 12 22.5 11.1 15.9 8.1 12.9 1.5 12 8.1 11.1 11.1 8.1 12 1.5Z" fill="currentColor"/></svg>'
};

function buildSky() {
  const el = document.getElementById('sky');
  const rnd = seeded(11);
  const kinds = ['star', 'spark', 'flake', 'star', 'flake', 'spark'];
  const cols = 4, rows = 4;
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const kind = kinds[(n++ + r) % kinds.length];
      const size = kind === 'star' ? 22 + rnd() * 10 : kind === 'flake' ? 16 + rnd() * 7 : 12 + rnd() * 8;
      const s = document.createElement('span');
      s.className = 'star';
      s.innerHTML = STAR_SHAPES[kind];
      s.style.left = ((c + 0.12 + rnd() * 0.76) / cols * 100) + '%';
      s.style.top = ((r + 0.1 + rnd() * 0.8) / rows * 88 + 2) + '%';
      s.style.margin = (-size / 2) + 'px 0 0 ' + (-size / 2) + 'px';
      s.style.setProperty('--s', size + 'px');
      s.style.setProperty('--c', rnd() < 0.2 ? '#FFE9A8' : '#E7E9F3');
      s.style.setProperty('--r', (rnd() * 40 - 20) + 'deg');
      s.style.setProperty('--t', (2.4 + rnd() * 2.6) + 's');
      s.style.setProperty('--dl', (-rnd() * 5) + 's');
      el.appendChild(s);
    }
  }
  for (let i = 0; i < 14; i++) {
    const d = document.createElement('span');
    d.className = 'star dot';
    d.style.left = (rnd() * 100) + '%';
    d.style.top = (rnd() * 92 + 2) + '%';
    d.style.setProperty('--s', (2 + rnd() * 1.6) + 'px');
    d.style.setProperty('--c', '#CFD6F0');
    d.style.setProperty('--r', '0deg');
    d.style.setProperty('--t', (2 + rnd() * 3) + 's');
    d.style.setProperty('--dl', (-rnd() * 5) + 's');
    el.appendChild(d);
  }
}

// Velitas pequeñas del inicio: [x%, ancho, alto, desplazamiento inferior, plano (0 atrás, 1 frente)]
const MINI_CANDLES = [
  [1, 30, 118, -24, 1], [11, 28, 84, -20, 0], [21, 32, 132, -24, 1], [33, 30, 150, -24, 1],
  [43, 26, 66, -14, 0], [50, 26, 54, -10, 0], [57, 30, 118, -24, 1], [68, 28, 92, -20, 0],
  [78, 32, 128, -24, 1], [89, 30, 104, -22, 1], [97, 30, 76, -20, 0]
];

const MINI_FLAME = '<svg class="mc-flame" viewBox="0 0 24 34"><path d="M12 1.5C17 9 22 15 22 22.5 22 29 17.5 33 12 33 6.5 33 2 29 2 22.5 2 15 7 9 12 1.5Z" fill="#FECF31" stroke="#F2B705" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 11C15 16 17.5 20 17.5 24.5 17.5 28.5 15 31 12 31 9 31 6.5 28.5 6.5 24.5 6.5 20 9 16 12 11Z" fill="#FFE58A"/><ellipse cx="12" cy="26.5" rx="3.2" ry="4.6" fill="#FFF8D6"/></svg>';

// Cuerpo de vela con borde irregular, como dibujado a mano
function miniBodySvg(w, h, rnd) {
  const j = () => (rnd() - 0.5) * 2.2;
  const m = 1.5, n = 5;
  let d = `M${m} ${3 + j()} Q${w / 2} ${-1 + j()} ${w - m} ${3 + j()}`;
  for (let i = 1; i <= n; i++) d += ` L${(w - m + j()).toFixed(1)} ${(3 + (h - 3) * i / n).toFixed(1)}`;
  d += ` L${m} ${h}`;
  for (let i = n - 1; i >= 1; i--) d += ` L${(m + j()).toFixed(1)} ${(3 + (h - 3) * i / n).toFixed(1)}`;
  d += ' Z';
  return `<svg class="mc-body" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">` +
    `<path d="M${w / 2} 3 L${w / 2} -7" stroke="rgba(190,200,240,.6)" stroke-width="1.6" stroke-linecap="round" fill="none"/>` +
    `<path d="${d}" fill="rgba(28,44,118,.55)" stroke="rgba(176,190,245,.45)" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

function buildMiniCandles() {
  const el = document.getElementById('mini-candles');
  const rnd = seeded(5);
  MINI_CANDLES.forEach(([x, w, h, b, front]) => {
    const c = document.createElement('div');
    c.className = 'mc';
    c.style.setProperty('--x', `calc(${x}% - ${w / 2}px)`);
    c.style.setProperty('--w', w + 'px');
    c.style.setProperty('--h', h + 'px');
    c.style.setProperty('--b', b + 'px');
    c.style.setProperty('--z', front ? 2 : 1);
    c.style.setProperty('--o', front ? 1 : 0.72);
    c.style.setProperty('--ft', (1.3 + rnd() * 1.1) + 's');
    c.style.setProperty('--dl', (-rnd() * 3) + 's');
    c.innerHTML = '<span class="mc-glow"></span>' + miniBodySvg(w, h, rnd) + MINI_FLAME;
    el.appendChild(c);
  });
}

// Confeti de papel picado al encender la vela
function burstConfetti(x, y) {
  const layer = document.getElementById('confetti');
  for (let i = 0; i < 36; i++) {
    const p = document.createElement('span');
    p.className = 'paper';
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    p.style.setProperty('--c', FOLK[i % FOLK.length]);
    p.style.setProperty('--w', rand(6, 10) + 'px');
    p.style.setProperty('--h', rand(10, 16) + 'px');
    p.style.setProperty('--dx', rand(-170, 170) + 'px');
    p.style.setProperty('--up', rand(-260, -120) + 'px');
    p.style.setProperty('--dn', rand(80, 260) + 'px');
    p.style.setProperty('--rot', rand(-200, 200) + 'deg');
    p.style.setProperty('--t', rand(2.2, 3.4) + 's');
    p.addEventListener('animationend', () => p.remove());
    layer.appendChild(p);
  }
}

// Inicializar
buildSky();
buildMiniCandles();
buildFireflies();
initPalette();
document.querySelectorAll('img').forEach(processAssetImage);
initStickers();

renderCandle(candleCanvas);
initMatchInteraction();
checkIncomingSharedCard();
