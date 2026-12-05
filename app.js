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
  strokes: [] // trazos del dibujo, para armar un enlace corto
};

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
  tCtx.restore();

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
  state.drawing = true;
  const pos = getCanvasCoords(e);
  state.lastX = pos.x;
  state.lastY = pos.y;
  state.strokes.push({ c: state.eraser ? 255 : PALETTE.indexOf(state.color), s: state.size, p: [[pos.x, pos.y]] });
  drawCrayonSegment(pos.x, pos.y, pos.x, pos.y);
  renderCandle(candleCanvas);
});

candleCanvas.addEventListener('pointermove', (e) => {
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

function packCard() {
  const out = [1]; // versión del formato
  const strokes = state.strokes.filter(s => s.p.length);
  pushVarint(out, strokes.length);
  strokes.forEach(s => {
    out.push(s.c, s.s);
    pushVarint(out, s.p.length);
    let px = 0, py = 0;
    s.p.forEach(([x, y], i) => {
      const qx = Math.max(0, Math.min(LOGICAL_W, Math.round(x)));
      const qy = Math.max(0, Math.min(LOGICAL_H, Math.round(y)));
      if (i === 0) { pushVarint(out, qx); pushVarint(out, qy); }
      else { pushZigzag(out, qx - px); pushZigzag(out, qy - py); }
      px = qx; py = qy;
    });
  });
  const text = new TextEncoder().encode(state.dedication.trim() || DEFAULT_TEXT);
  pushVarint(out, text.length);
  return new Uint8Array(out.concat(Array.from(text)));
}

function unpackCard(bytes) {
  let pos = 0;
  const readVarint = () => { let n = 0, sh = 0, b; do { b = bytes[pos++]; n |= (b & 127) << sh; sh += 7; } while (b & 128); return n >>> 0; };
  const readZigzag = () => { const v = readVarint(); return (v & 1) ? -((v + 1) / 2) : v / 2; };
  if (bytes[pos++] !== 1) throw new Error('formato desconocido');
  const strokes = [];
  const n = readVarint();
  for (let i = 0; i < n; i++) {
    const c = bytes[pos++], s = bytes[pos++], len = readVarint();
    const p = []; let x = 0, y = 0;
    for (let k = 0; k < len; k++) {
      if (k === 0) { x = readVarint(); y = readVarint(); }
      else { x += readZigzag(); y += readZigzag(); }
      p.push([x, y]);
    }
    strokes.push({ c, s, p });
  }
  const tl = readVarint();
  return { strokes, text: new TextDecoder().decode(bytes.subarray(pos, pos + tl)) };
}

async function buildShareUrl() {
  let bytes = packCard();
  let prefix = 'c'; // c = comprimido, r = sin comprimir
  if (window.fflateLite) {
    bytes = window.fflateLite.deflateSync(bytes, { level: 9 });
  } else if (typeof CompressionStream !== 'undefined') {
    bytes = await streamBytes(bytes, new CompressionStream('deflate-raw'));
  } else {
    prefix = 'r';
  }
  const url = new URL(window.location.href.split('?')[0].split('#')[0]);
  url.search = '';
  url.hash = '';
  return url.toString() + '?' + prefix + '=' + toB64Url(bytes);
}

function replayStrokes(strokes) {
  const saved = { color: state.color, size: state.size, eraser: state.eraser };
  paintCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  strokes.forEach(s => {
    state.eraser = s.c === 255;
    state.color = PALETTE[s.c] || PALETTE[0];
    state.size = s.s;
    if (s.p.length === 1) drawCrayonSegment(s.p[0][0], s.p[0][1], s.p[0][0], s.p[0][1]);
    for (let i = 1; i < s.p.length; i++) drawCrayonSegment(s.p[i - 1][0], s.p[i - 1][1], s.p[i][0], s.p[i][1]);
  });
  Object.assign(state, saved);
}

function showSharedCard(text) {
  state.dedication = text || '';
  document.getElementById('share-actions').classList.add('hidden');
  document.getElementById('recipient-actions').classList.remove('hidden');
  document.getElementById('final-hint').textContent = 'Alguien encendió una velita para ti. Toca el sobre';
  showScreen(5);
}

function checkIncomingSharedCard() {
  const params = new URLSearchParams(window.location.search);

  // Enlace nuevo (corto)
  const packed = params.get('c') || params.get('r');
  if (packed) {
    const compressed = params.has('c');
    (async () => {
      try {
        let bytes = fromB64Url(packed);
        if (compressed) {
          bytes = window.fflateLite
            ? window.fflateLite.inflateSync(bytes)
            : await streamBytes(bytes, new DecompressionStream('deflate-raw'));
        }
        const card = unpackCard(bytes);
        replayStrokes(card.strokes);
        renderCandle(candleFinalCanvas);
        showSharedCard(card.text);
      } catch (err) {
        console.error('No se pudo abrir la carta:', err);
        const sub = document.querySelector('.home-sub');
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
  document.getElementById('letter-modal-text').textContent =
    state.dedication.trim() || 'Que esta luz ilumine todos tus deseos en este Día de las Velitas.';
  modal.classList.remove('hidden');
});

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

function resetApp() {
  window.history.replaceState({}, '', window.location.pathname);
  paintCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  state.strokes = [];
  renderCandle(candleCanvas);
  state.matchStruck = false;
  state.candleLit = false;
  state.dedication = '';
  dedicationInput.value = '';
  charCount.textContent = '0 / 320';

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

renderCandle(candleCanvas);
initMatchInteraction();
checkIncomingSharedCard();