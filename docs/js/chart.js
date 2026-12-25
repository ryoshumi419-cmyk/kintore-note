// 単一系列の折れ線・棒グラフ(SVG)。タップ/ドラッグ/矢印キーで値を表示する。
import { niceTicks, parseYmd } from './core.js';

const NS = 'http://www.w3.org/2000/svg';
const H = 220, TOP = 26, BOTTOM = 26, RIGHT = 14;

function add(parent, tag, attrs, text) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}

// opts: { type:'line'|'bar', label, value(v), tick(v), date(d), axisDate(d) }
export function drawChart(box, points, opts) {
  box.textContent = '';
  const W = box.clientWidth;
  if (!W || !points.length) return;
  const bar = opts.type === 'bar';
  const vals = points.map((p) => p.v);
  let lo = bar ? 0 : Math.min(...vals), hi = Math.max(...vals);
  if (!bar && lo === hi) { lo = Math.max(0, lo * 0.9); hi = hi * 1.1 || 1; }
  const ticks = niceTicks(lo, hi);
  const y0 = ticks[0], y1 = ticks.at(-1);

  const svg = add(box, 'svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, tabindex: 0, role: 'img', 'aria-label': opts.label });
  const tickEls = ticks.map((t) => add(svg, 'text', { class: 'tick', 'text-anchor': 'end' }, opts.tick(t)));
  const left = Math.ceil(Math.max(...tickEls.map((t) => t.getComputedTextLength()))) + 10;
  const y = (v) => TOP + (1 - (v - y0) / (y1 - y0)) * (H - TOP - BOTTOM);
  ticks.forEach((t, i) => {
    tickEls[i].setAttribute('x', left - 8);
    tickEls[i].setAttribute('y', y(t) + 4);
    add(svg, 'line', { class: bar && i === 0 ? 'base' : 'grid', x1: left, x2: W - RIGHT, y1: y(t), y2: y(t) });
  });

  const n = points.length, plot = W - left - RIGHT, band = plot / n;
  const t0 = parseYmd(points[0].d).getTime(), t1 = parseYmd(points[n - 1].d).getTime();
  const x = bar
    ? (i) => left + band * (i + 0.5)
    : (i) => (n === 1 ? left + plot / 2 : left + 8 + ((parseYmd(points[i].d) - t0) / (t1 - t0)) * (plot - 16));

  // 横軸の日付。前のラベルと重なるものは省く
  const want = Math.max(1, Math.min(n - 1, Math.floor(plot / 70)));
  let edge = -Infinity;
  for (const i of new Set(Array.from({ length: want + 1 }, (_, k) => Math.round((k * (n - 1)) / want)))) {
    const t = add(svg, 'text', { class: 'tick', y: H - 7 }, opts.axisDate(points[i].d));
    const w = t.getComputedTextLength();
    const px = Math.max(left, Math.min(W - w, x(i) - w / 2));
    if (px < edge + 8) { t.remove(); continue; }
    t.setAttribute('x', px);
    edge = px + w;
  }

  const cross = bar ? null : add(svg, 'line', { class: 'cross', y1: TOP, y2: H - BOTTOM, visibility: 'hidden' });
  let marks;
  if (bar) {
    const bw = Math.min(24, Math.max(1, band - 2));
    marks = points.map((p, i) => {
      const top = y(p.v), h = y(0) - top, r = Math.min(4, bw / 2, h), l = x(i) - bw / 2;
      return add(svg, 'path', {
        class: 'bar',
        d: h <= 0 ? '' : `M${l} ${y(0)}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z`,
      });
    });
  } else {
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.v)}`).join('');
    if (n > 1) {
      add(svg, 'path', { class: 'area', d: `${path}L${x(n - 1)} ${H - BOTTOM}L${x(0)} ${H - BOTTOM}z` });
      add(svg, 'path', { class: 'line', d: path });
    }
    // 点が密なときは最後の点だけ描く
    marks = points.map((p, i) => add(svg, 'circle', {
      class: 'dot', cx: x(i), cy: y(p.v), r: 4, visibility: plot / n > 14 || i === n - 1 ? 'visible' : 'hidden',
    }));
  }

  // 値ラベル: 棒は最大値、線は最新値だけ
  const li = bar ? vals.indexOf(Math.max(...vals)) : n - 1;
  if (vals[li] > 0) {
    const t = add(svg, 'text', { class: 'val', y: y(vals[li]) - 10 }, opts.value(vals[li]));
    const w = t.getComputedTextLength();
    t.setAttribute('x', Math.max(left, Math.min(W - w - 2, x(li) - w / 2)));
  }

  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  const strong = document.createElement('strong'), small = document.createElement('span');
  tip.append(strong, small);
  box.append(tip);

  let cur = -1;
  const show = (i) => {
    if (cur >= 0) marks[cur].classList.remove('on');
    cur = i;
    marks[i].classList.add('on');
    strong.textContent = opts.value(points[i].v);
    small.textContent = opts.date(points[i].d);
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(i) - tip.offsetWidth / 2)) + 'px';
    tip.style.top = Math.max(0, y(points[i].v) - tip.offsetHeight - 14) + 'px';
    if (cross) { cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible'); }
  };
  const hide = () => {
    if (cur >= 0) marks[cur].classList.remove('on');
    cur = -1;
    tip.hidden = true;
    cross?.setAttribute('visibility', 'hidden');
  };
  const point = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    show(best);
  };
  svg.addEventListener('pointerdown', point);
  svg.addEventListener('pointermove', point);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    show(cur < 0 ? n - 1 : Math.max(0, Math.min(n - 1, cur + step)));
  });
}
