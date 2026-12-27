// 画面の描画と操作
import {
  PARTS, PART_SHORT, KINDS, STEPS, METRICS, newId, ymd, parseYmd, addDays, addMonths, weekStart, isYmd,
  num, fmt, validSet, setScore, setText, byDate, previousEntry, bestScore, goalOf, advice, recommend, needBackup, nextWeight, FEELS, RESTS,
  exerciseSeries, workoutTotals, buckets, normalize,
} from './core.js';
import { store, load, save, onExternalChange } from './store.js';
import { drawChart } from './chart.js';
import { BASICS, GUIDE, TEMPLATES, HOWTO, FAQ, WORDS, GEAR, gearOf, isEasy, isSimilar, SETUP, GYM } from './guide.js';
import { figure, thumb, pinFigure } from './figures.js';
import { initRest, startRest, addRest, stopRest } from './timer.js';

const $ = (s, root = document) => root.querySelector(s);
const view = $('#view'), picker = $('#picker'), guide = $('#guide');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ui = {
  month: ymd().slice(0, 7) + '-01', day: ymd(),
  period: '3m', total: 'volume', exId: null, metric: 'max',
  pickFilter: 'all', guideFilter: 'all', guideQ: '',
};

// ---- 共通 ----
const db = () => store.data;
const ex = (id) => db().exercises.find((e) => e.id === id);
const kindOf = (id) => ex(id)?.kind ?? 'weight';
// 重さを増やす幅: 種目ごとの指定、なければ道具ごとの設定
const autoStep = (id) => ([GEAR.dumbbell, GEAR.free].includes(gearOf(id)) ? db().dbStep : db().step);
const stepOf = (id) => ex(id)?.step ?? autoStep(id);
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const dateText = (s, year = false) => {
  const d = parseYmd(s);
  return `${year ? d.getFullYear() + '年' : ''}${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`;
};
const md = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; };

let toastTimer;
function hideToast() {
  const t = $('#toast');
  t.classList.remove('show');
  if (t.showPopover && t.matches(':popover-open')) t.hidePopover();
}
function toast(msg) {
  // popover に対応していれば、開いているダイアログより手前に出す
  const t = $('#toast');
  if (t.showPopover) {
    if (t.matches(':popover-open')) t.hidePopover();
    t.showPopover();
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3200);
}
function commit() {
  if (!save()) toast('保存できませんでした。端末の空き容量を確認してください');
}

const I = {
  home: '<path d="M3 12h18M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5"/>',
  menus: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7"/>',
  graph: '<path d="M4 4v16h16M7.5 15l4-4.5 3 2.5 5-6.5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.8h.01"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  back: '<path d="M14.5 5l-7 7 7 7"/>', next: '<path d="M9.5 5l7 7-7 7"/>',
  up: '<path d="M6 14.5l6-6 6 6"/>', down: '<path d="M6 9.5l6 6 6-6"/>',
  trash: '<path d="M5 7h14M10 4h4M7 7l1 13h8l1-13M10.5 11v5.5M13.5 11v5.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const iconBtn = (act, name, label, attrs = '') =>
  `<button class="icon" id="${act}${attrs.replace(/\W+/g, '-')}" data-act="${act}" ${attrs} aria-label="${esc(label)}">${icon(name)}</button>`;
const top = (title, left = '', right = '') => `<header class="top">${left}<h1>${title}</h1>${right}</header>`;
const backBtn = (to) => `<a class="icon" href="#${to}" aria-label="戻る">${icon('back')}</a>`;
const options = (list, sel) =>
  list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const seg = (key, list, sel, label) =>
  `<div class="seg" role="group" aria-label="${label}">${list.map(([v, t]) =>
    `<button id="seg-${key}-${v}" data-act="seg" data-key="${key}" data-v="${v}" aria-pressed="${v === sel}">${t}</button>`).join('')}</div>`;

const partsOf = (ws) => {
  const has = new Set(ws.flatMap((w) => w.entries.map((e) => ex(e.exId)?.part)));
  return PARTS.filter((p) => has.has(p));
};

// ---- ホーム ----
const PLATES = [ // 国際規格のプレート色: 25/20/15/10/5kg
  ['#d5263a', 88], ['#2a6fd0', 88], ['#f0b91c', 78], ['#2c9a4b', 66], ['#f3f3ef', 50], ['#d5263a', 40], ['#2a6fd0', 34],
];
function barbell(n) {
  let s = '<rect x="18" y="57" width="324" height="6" rx="3" fill="#b9bec6"/><rect x="18" y="57" width="324" height="2" rx="1" fill="#e4e7eb"/>';
  s += [[18, 98], [254, 98]].map(([x, w]) => `<rect x="${x}" y="54" width="${w - 10}" height="12" rx="2" fill="#8f959e"/>`).join('');
  s += '<rect x="106" y="49" width="7" height="22" rx="2" fill="#dfe2e6"/><rect x="247" y="49" width="7" height="22" rx="2" fill="#dfe2e6"/>';
  PLATES.slice(0, n).forEach(([c, h], i) => {
    for (const x of [94 - i * 12, 255 + i * 12]) {
      s += `<rect x="${x}" y="${60 - h / 2}" width="11" height="${h}" rx="3" fill="${c}"/><rect x="${x + 7}" y="${60 - h / 2}" width="4" height="${h}" rx="2" fill="#000" opacity=".22"/>`;
    }
  });
  return `<svg viewBox="0 0 360 120" class="barbell" aria-hidden="true">${s}</svg>`;
}

function homeView() {
  const today = ymd(), mon = weekStart(today);
  const done = new Set(db().workouts.map((w) => w.date));
  const week = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const n = week.filter((d) => done.has(d)).length;
  const a = db().active, last = db().workouts.at(-1);
  const status = done.has(today) ? '今日はおつかれさまでした。ゆっくり休みましょう'
    : !db().workouts.length ? 'まずは週2日をめざしましょう'
      : done.has(addDays(today, -1)) ? '昨日もがんばりました。同じ部位は1〜2日休ませましょう'
        : '週2〜3日が目安です';
  const choose = !a && !db().welcomed && !db().workouts.length;
  const rec = recommend(db().menus, db().workouts, (id) => ex(id)?.part, today);
  const next = rec?.menu, wait = rec?.readyOn, rest = db().menus.filter((m) => m !== next);
  return `
  <section class="hero">
    <header class="top"><h1>${dateText(today)}</h1><a class="icon" href="#help" aria-label="使い方">${icon('help')}</a><a class="icon" href="#settings" aria-label="設定">${icon('gear')}</a></header>
    ${barbell(n)}
    <p class="count">今週 <b>${n}</b> 日トレーニング</p>
    <p class="status">${status}</p>
    <ol class="week">${week.map((d) => `<li class="${done.has(d) ? 'did' : ''} ${d === today ? 'now' : ''}">
      <span>${WD[parseYmd(d).getDay()]}</span><i>${done.has(d) ? icon('check') + '<em class="sr">実施</em>' : parseYmd(d).getDate()}</i></li>`).join('')}</ol>
  </section>
  <div class="pad">
    ${a ? `<a class="resume" href="#workout"><span><b>${esc(a.name || 'トレーニング')}</b><small>${a.editId ? '記録を編集中' : '記録の途中です'}・${dateText(a.date)}</small></span><strong>続ける</strong></a>` : ''}
    ${choose ? `<section class="card welcome"><h2>はじめての方へ</h2><p>どこでトレーニングしますか? 初心者向けのメニューを用意します。</p>
      <div class="pick">${[[TEMPLATES[0], 'ジムで', 'マシンを使う'], [TEMPLATES[1], '自宅で', '道具はいらない']].map(([t, name, sub]) =>
        `<button data-act="welcome" data-t="${t.id}">${thumb(t.items[0][0])}<b>${name}</b><small>${sub}</small></button>`).join('')}</div>
      <button class="text" data-act="skipWelcome">自分でメニューを作る</button></section>`
    : next ? `<section class="card next"><small>${wait ? `今日は休むのがおすすめ。次は${wait === addDays(today, 1) ? '明日' : dateText(wait)}以降` : done.has(today) ? '次回のおすすめ' : rest.length ? '今日のおすすめ' : 'あなたのメニュー'}</small><h2>${esc(next.name || '名前なし')}</h2>
      <ul class="mini">${next.items.map((i) => `<li><button data-act="guide" data-id="${esc(i.exId)}">${thumbBox(i.exId)}<span><b>${esc(ex(i.exId)?.name)}</b><small>${i.sets}セット</small></span></button></li>`).join('')}</ul>
      ${wait ? '<p class="note">今日か昨日に使った部位が含まれています。</p>' : ''}
      ${a ? '' : `<button class="${wait ? 'line' : 'main'}" data-act="start" data-menu="${esc(next.id)}">${wait ? '休まずに今日はじめる' : 'はじめる'}</button>`}<p class="note">約${minutes(next)}分</p></section>` : ''}
    ${!choose && !a && db().workouts.length < 5 && next?.items.some((i) => SETUP[i.exId]) ? `<ul class="list"><li><a class="row" href="#gym"><span><b>はじめてジムに行く人へ</b><small>持ち物、当日の流れ、マシンの使い方</small></span>${icon('next')}</a></li></ul>` : ''}
    ${choose || a ? '' : `<h2>${next ? 'ほかのメニュー' : 'メニューを選んで開始'}</h2>
    <ul class="list">${rest.map((m) => `<li><button class="row" data-act="start" data-menu="${esc(m.id)}">
      <span><b>${esc(m.name || '名前なし')}</b><small>${m.items.map((i) => esc(ex(i.exId)?.name)).join('、') || '種目が未登録です'}</small></span>${icon('next')}</button></li>`).join('')}
      <li><a class="row" href="#templates"><span><b>おすすめメニューを見る</b><small>目的に合わせて追加できます</small></span>${icon('next')}</a></li>
      <li><button class="row" data-act="start"><span><b>メニューなしで開始</b><small>種目をその場で選びます</small></span>${icon('next')}</button></li></ul>`}
    ${!a && needBackup(db(), today) ? `<section class="card"><h2>記録を守りましょう</h2><p>記録はこのスマホの中だけにあります。ファイルに保存しておくと、故障や機種変更のときに戻せます。</p>
      <div class="btns wide"><button class="line" data-act="export">ファイルに保存</button><button class="text" data-act="backupLater">あとで</button></div></section>` : ''}
    ${last ? `<h2>前回のトレーニング</h2>${workoutCard(last)}` : ''}
  </div>`;
}
const thumbBox = (id) => `<span class="thumb">${thumb(id) || icon('home')}</span>`;
// 1セット約40秒+休憩90秒で見積もり、5分単位に丸める
const minutes = (m) => Math.max(5, Math.round((m.items.reduce((a, i) => a + i.sets, 0) * 130) / 300) * 5);

function templatesView() {
  return `${top('おすすめメニュー', backBtn('menus'))}<div class="pad">${TEMPLATES.map((t) => `<section class="card"><small>${t.for}・約${minutes({ items: t.items.map(([, sets]) => ({ sets })) })}分</small><h2>${t.name}</h2>
    <p>${t.text}</p><ul class="mini">${t.items.map(([id, sets]) => `<li><button data-act="guide" data-id="${id}">${thumbBox(id)}<span><b>${esc(GUIDE[id].name)}</b><small>${sets}セット</small></span></button></li>`).join('')}</ul>
    ${db().menus.some((m) => m.name === t.name) ? '<p class="note">追加済みです</p>' : `<button class="line" data-act="addTemplate" data-t="${t.id}">このメニューを追加</button>`}</section>`).join('')}</div>`;
}
function addTemplate(id) {
  const t = TEMPLATES.find((x) => x.id === id);
  const items = t.items.map(([exId, sets]) => {
    const e = ex(exId) ?? db().exercises.find((x) => x.name === GUIDE[exId].name);
    if (e) e.hidden = false;
    return e && { exId: e.id, sets };
  }).filter(Boolean);
  db().menus = [{ id: newId(), name: t.name, items }, ...db().menus];
  db().welcomed = true;
}

function gymView() {
  const ul = (l) => `<ul class="dots">${l.map((t) => `<li>${t}</li>`).join('')}</ul>`;
  return `${top('はじめてのジム', backBtn('home'))}<div class="pad">
    <section class="card"><h2>当日の流れ</h2><ol class="steps">${GYM.flow.map(([a, b]) => `<li><span><b>${a}</b><small>${b}</small></span></li>`).join('')}</ol></section>
    <section class="card"><h2>持ち物</h2>${ul(GYM.bring)}</section>
    <section class="card"><h2>マシンの使い方</h2>${pinFigure()}${ul(GYM.machine)}</section>
    <section class="card"><h2>困ったときの聞き方</h2>${ul(GYM.ask)}</section>
    <section class="card"><h2>みんなで使うために</h2>${ul(GYM.manner)}</section>
    <a class="main" href="#home">ホームへ</a><a class="line" href="#help">アプリの使い方</a></div>`;
}

function helpView() {
  return `${top('使い方', backBtn('home'))}<div class="pad">
    <section class="card"><h2>記録の流れ</h2><ol class="steps">${HOWTO.map(([a, b]) => `<li><span><b>${a}</b><small>${b}</small></span></li>`).join('')}</ol></section>
    <section class="card"><h2>けがを防ぐために</h2><ul class="dots">${BASICS.map((t) => `<li>${t}</li>`).join('')}</ul></section>
    <a class="line" href="#gym">はじめてジムに行くとき</a>
    <h2>よくある質問</h2><div class="card qa">${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
    <h2>用語</h2><dl class="card words">${WORDS.map(([w, t]) => `<div><dt>${w}</dt><dd>${t}</dd></div>`).join('')}</dl>
    <a class="line" href="#guides">種目のやり方を見る</a></div>`;
}

function doneView() {
  const w = db().workouts.find((x) => x.id === ui.doneId);
  if (!w) return homeView();
  const t = workoutTotals(w, kindOf), days = new Set(db().workouts.map((x) => x.date)).size;
  const pr = w.entries.filter((e) => {
    const k = kindOf(e.exId), best = bestScore(db().workouts, e.exId, k, w.date, w.id);
    return best > 0 && e.sets.some((s) => setScore(s, k) > best + 1e-6);
  });
  return `${top('おつかれさまでした')}<div class="pad">
    <div class="tiles"><div><small>セット</small><b>${t.sets}</b></div>${t.volume ? `<div><small>合計重量</small><b>${fmt(t.volume, 0)}<i>kg</i></b></div>` : ''}<div><small>これまで</small><b>${days}<i>日</i></b></div></div>
    ${pr.length ? `<section class="card"><h2>自己ベスト更新</h2><ul class="dots">${pr.map((e) => `<li>${esc(ex(e.exId).name)}</li>`).join('')}</ul></section>` : ''}
    <section class="card"><h2>このあと</h2><ul class="dots"><li>水分をとり、使った部位をゆっくり伸ばしましょう。</li><li>使った部位は1〜2日休ませましょう。</li><li>次に同じ種目をするときは、今日の重さと回数が最初から入ります。</li></ul></section>
    ${workoutCard(w)}
    <a class="main" href="#home">ホームへ</a><a class="line" href="#calendar">カレンダーで見る</a></div>`;
}

function workoutCard(w, tools = false) {
  const t = workoutTotals(w, kindOf);
  return `<article class="card"><header><div><h3>${esc(w.name || 'トレーニング')}</h3>
    <small>${dateText(w.date)}・${t.sets}セット${t.volume ? `・${fmt(t.volume, 0)}kg` : ''}</small></div>
    ${tools ? `<div class="btns">${iconBtn('delWorkout', 'trash', '記録を削除', `data-id="${esc(w.id)}"`)}<button class="sub" data-act="editWorkout" data-id="${esc(w.id)}">編集</button></div>` : ''}</header>
    <dl>${w.entries.map((e) => `<div><dt>${esc(ex(e.exId)?.name)}</dt><dd>${e.sets.map((s) => `<span>${setText(s, kindOf(e.exId))}</span>`).join(' ')}</dd></div>`).join('')}</dl>
    ${w.memo ? `<p class="memo">${esc(w.memo)}</p>` : ''}</article>`;
}

// ---- トレーニング記録 ----
function makeSets(exId, count, date) {
  const prev = previousEntry(db().workouts, exId, date)?.sets;
  return Array.from({ length: count ?? prev?.length ?? 3 }, (_, i) => {
    const s = prev?.[Math.min(i, prev.length - 1)];
    return { w: s?.w ?? null, r: s?.r ?? goalOf(kindOf(exId)) };
  });
}

function start(menu, date = ymd()) {
  if (db().active) {
    toast('記録の途中のトレーニングを先に終えてください');
    location.hash = 'workout';
    return;
  }
  db().active = {
    id: newId(), editId: null, date, at: Date.now(), name: menu?.name ?? '', menuId: menu?.id ?? '', memo: '', restUntil: 0,
    step: Boolean(menu?.items.length) && db().mode === 'step' && date === ymd(), warm: false, cur: 0,
    entries: (menu?.items ?? []).map((i) => ({ exId: i.exId, sets: makeSets(i.exId, i.sets, date) })),
  };
  commit();
  location.hash = 'workout';
}

const field = (ei, si, key, v, label) => `<div class="step" data-l="${label}">
  <button data-act="step" data-e="${ei}" data-s="${si}" data-k="${key}" data-d="-1" aria-label="${label}を減らす">−</button>
  <input id="f-${ei}-${si}-${key}" data-set data-e="${ei}" data-s="${si}" data-k="${key}" inputmode="${key === 'w' ? 'decimal' : 'numeric'}" value="${v ?? ''}" placeholder="${key === 'w' ? 'kg' : ''}" maxlength="7" autocomplete="off" aria-label="${si + 1}セット目 ${label}">
  <button data-act="step" data-e="${ei}" data-s="${si}" data-k="${key}" data-d="1" aria-label="${label}を増やす">+</button></div>`;

function workoutView() {
  const a = db().active;
  if (!a) {
    return `${top('記録', backBtn('home'))}<div class="pad"><p class="empty">記録中のトレーニングはありません。</p><a class="main" href="#home">ホームへ</a></div>`;
  }
  if (a.step && a.entries.length) return stepView(a);
  const all = a.entries.flatMap((e) => e.sets), fin = all.filter((s) => s.done).length;
  return `${top(a.editId ? '記録を編集' : 'トレーニング', backBtn('home'), `<span class="prog">${fin} / ${all.length} セット</span>`)}
  <div class="pad">
    ${!a.editId && !db().workouts.length ? `<section class="card tipcard"><h2>記録のしかた</h2><ol class="steps"><li><span>図を押して、やり方を確かめる</span></li><li><span>重さと回数を入れる。回数は10回が目安</span></li><li><span>1セット終わったら ✓ を押し、1〜2分休む</span></li></ol></section>` : ''}
    ${!a.editId && a.entries.length ? '<button class="line" data-act="mode" data-v="step">案内を見ながら1種目ずつ進める</button>' : ''}
    <div class="two"><label>名前<input id="wName" data-w="name" value="${esc(a.name)}" maxlength="60" placeholder="例: 胸の日"></label>
      <label>日付<input id="wDate" data-w="date" type="date" value="${a.date}" max="${ymd()}"></label></div>
    ${a.entries.map((e, ei) => {
      const x = ex(e.exId), k = x.kind;
      const prev = previousEntry(db().workouts, e.exId, a.date, a.editId);
      const best = bestScore(db().workouts, e.exId, k, a.date, a.editId);
      const unit = k === 'time' ? '秒' : '回', gear = k === 'weight' ? gearOf(e.exId) : null;
      const tip = tipOf(e.exId, prev);
      return `<section class="card ex"><header>${figBtn(e.exId)}<div><h3>${esc(x.name)}</h3>
        <small>${prev ? `前回 ${md(prev.workout.date)}: ${prev.sets.map((s) => `<span>${setText(s, k)}</span>`).join(' ')}` : 'はじめての種目です'}</small></div>
        ${iconBtn('delEntry', 'close', x.name + 'を外す', `data-e="${ei}"`)}</header>
        ${a.editId ? '' : `<p class="advice">${tip}${gear ? ` <span>${gear.rule}</span>` : ''}</p>`}
        <div class="sets ${k}"><div class="set head"><span></span>${k === 'weight' ? '<span>重量 kg</span>' : ''}<span>${unit === '秒' ? '時間 秒' : '回数'}</span><span>完了</span></div>
        ${e.sets.map((s, si) => `<div class="set ${s.done ? 'done' : ''}"><span class="no">${si + 1}</span>
          ${k === 'weight' ? field(ei, si, 'w', s.w, '重量') : ''}${field(ei, si, 'r', s.r, unit === '秒' ? '時間' : '回数')}
          <button class="tick-btn" id="done-${ei}-${si}" data-act="done" data-e="${ei}" data-s="${si}" aria-pressed="${!!s.done}" aria-label="${si + 1}セット目を完了">${icon('check')}</button>
          ${s.done && best > 0 && setScore(s, k) > best + 1e-6 ? '<p class="pr">自己ベスト更新</p>' : ''}</div>`).join('')}</div>
        <div class="btns"><button class="sub" id="addSet-${ei}" data-act="addSet" data-e="${ei}">セットを追加</button>
          ${e.sets.length > 1 ? `<button class="sub" id="delSet-${ei}" data-act="delSet" data-e="${ei}">セットを減らす</button>` : ''}
          ${a.editId || e.sets.every((s) => s.done) ? '' : `<button class="sub" data-act="swap" data-e="${ei}">代わりの種目</button>`}</div></section>`;
    }).join('') || '<p class="empty">種目を追加して記録を始めましょう。</p>'}
    <button class="line" data-act="pickForWorkout">種目を追加</button>
    <label>メモ<textarea id="wMemo" data-w="memo" rows="2" maxlength="1000" placeholder="体調やフォームの気づきなど">${esc(a.memo)}</textarea></label>
    <button class="main" data-act="finish">${a.editId ? '変更を保存' : 'トレーニングを終了して保存'}</button>
    <button class="text" data-act="discard">${a.editId ? '変更をやめる' : '記録を破棄'}</button>
  </div>`;
}

const tipOf = (id, prev) => {
  const k = kindOf(id);
  if (prev) return advice(prev.sets, k, stepOf(id), prev.plan);
  return k === 'weight' ? gearOf(id)?.first || '軽い重さから始めます。' : `まずは${goalOf(k)}${k === 'time' ? '秒' : '回'}が目安です。できる範囲で大丈夫です。`;
};

// 1種目ずつ案内する画面: 準備運動 → 探す・合わせる → セット → 感想と休憩 → 次の種目
const firstOpen = (e) => e.sets.findIndex((s) => !s.done);
function stepView(a) {
  const n = a.entries.length, all = a.entries.flatMap((e) => e.sets), fin = all.filter((s) => s.done).length;
  const head = (right) => `${top(esc(a.name || 'トレーニング'), backBtn('home'), `<span class="prog">${right}</span>`)}
    <div class="bar"><i style="width:${(fin / all.length) * 100}%"></i></div>`;
  const list = '<button class="text" data-act="mode" data-v="list">全部の種目を一覧で見る</button>';
  if (!a.warm && !fin) {
    return `${head(`${n}種目`)}<div class="pad"><section class="card"><h2>まずは準備運動</h2>
      <p>5分ほど、会話ができるくらいの楽な速さで体を温めます。</p><ul class="dots"><li>ジム: ランニングマシンで歩くか、自転車をこぐ</li><li>自宅: その場で足踏みをして、肩を大きく回す</li></ul></section>
      <button class="main big" data-act="warm">準備できた</button>
      <h2>今日やること</h2><ol class="card steps plan">${a.entries.map((e) => `<li><span><b>${esc(ex(e.exId).name)}</b><small>${e.sets.length}セット</small></span></li>`).join('')}</ol>${list}</div>`;
  }
  if (fin === all.length) {
    return `${head('完了')}<div class="pad"><section class="card"><h2>全部終わりました</h2><p>下のボタンで保存しましょう。</p></section>${feelCard(a)}
      <label>メモ<textarea id="wMemo" data-w="memo" rows="2" maxlength="1000" placeholder="座席の番号や、体調など">${esc(a.memo)}</textarea></label>
      <button class="main big" data-act="finish">終了して保存</button>${list}</div>`;
  }
  const ei = Math.min(a.cur, n - 1), e = a.entries[ei], x = ex(e.exId), k = x.kind, si = firstOpen(e);
  const prev = previousEntry(db().workouts, e.exId, a.date), gear = gearOf(e.exId), set = SETUP[e.exId];
  const doneSets = e.sets.filter((s) => s.done);
  const doneList = doneSets.length ? `<p class="log">${doneSets.map((s, i) => `<span>${i + 1}セット目 ${setText(s, k)}</span>`).join('')}<button class="sub" data-act="undo" data-e="${ei}">1つ取り消す</button></p>` : '';
  const title = `<h2 class="exname">${esc(x.name)}</h2>`;
  if (si < 0) {
    const ni = nextOpen(a, ei);
    return `${head(`${ei + 1} / ${n} 種目`)}<div class="pad">${feelCard(a)}<section class="card">${title}<p>この種目は終わりです。</p>${doneList}</section>
      <button class="main big" data-act="goto" data-e="${ni}">次の種目へ: ${esc(ex(a.entries[ni].exId).name)}</button>${list}</div>`;
  }
  const s = e.sets[si], find = set?.f ?? gear?.find, unit = k === 'time' ? '秒' : '回';
  const prep = [
    find && [gear.name === 'マシン' ? 'マシンを探す' : '場所と道具', find],
    set && ['座席や位置を合わせる', set.a],
    x.note && ['自分のメモ', esc(x.note)],
    [k === 'weight' ? '重さを決める' : '目安', `${tipOf(e.exId, prev)}${k === 'weight' && gear?.rule ? ` ${gear.rule}` : ''}`],
  ].filter(Boolean);
  // 1セット目は探し方と図を先に、2セット目からは入力を先に出す
  const how = `<section class="card now">${si === 0 ? title : '<h2>動きの確認</h2>'}${figure(e.exId).replace('class="figs"', 'class="figs flat"')}
      <button class="line" data-act="guide" data-id="${esc(e.exId)}">手順と注意を見る</button>
      ${si === 0 ? `<ol class="steps">${prep.map(([t, b]) => `<li><span><b>${t}</b><small>${b}</small></span></li>`).join('')}</ol>` : doneList}</section>`;
  const box = `<section class="card setbox">${si === 0 ? '' : title}<h2>${si + 1}セット目 <small>全${e.sets.length}セット</small></h2>
      ${k === 'weight' ? `<div class="big-field"><span>重さ kg</span>${field(ei, si, 'w', s.w, '重量')}</div>
        ${s.w === null && gear?.quick ? `<div class="chips">${gear.quick.map((q) => `<button data-act="quick" data-e="${ei}" data-s="${si}" data-v="${q}">${q}kg</button>`).join('')}</div>` : ''}` : ''}
      <div class="big-field"><span>${k === 'time' ? '時間 秒' : '回数'}</span>${field(ei, si, 'r', s.r, k === 'time' ? '時間' : '回数')}</div>
      <p class="note">${k === 'time' ? '姿勢が崩れたら、そこで終わりにします。' : 'ゆっくり動かします。できた回数に直してから押してください。'}</p>
      <button class="main big" id="done-${ei}-${si}" data-act="done" data-e="${ei}" data-s="${si}">${si + 1}セット目が終わった</button></section>`;
  return `${head(`${ei + 1} / ${n} 種目`)}<div class="pad">${feelCard(a)}
    ${si === 0 ? how + box : box + how}
    <div class="btns wide"><button class="sub" data-act="swap" data-e="${ei}">${set ? 'マシンが空いていない' : '代わりの種目'}</button>${nextOpen(a, ei) !== ei ? `<button class="sub" data-act="later" data-e="${ei}">あとに回す</button>` : ''}</div>
    ${list}</div>`;
}
// まだ終わっていない次の種目(後ろを先に探し、なければ前に戻る)
function nextOpen(a, ei) {
  const n = a.entries.length;
  for (let i = 1; i <= n; i++) if (firstOpen(a.entries[(ei + i) % n]) >= 0) return (ei + i) % n;
  return ei;
}
// 直前に終えたセットの重さの感想を聞く
function feelCard(a) {
  const e = a.entries[a.last?.[0]], s = e?.sets[a.last[1]];
  if (!s?.done || kindOf(e.exId) !== 'weight') return '';
  if (s.f) return '';
  return `<section class="card feel"><h2>${fmt(s.w, 2)}kgはどうでしたか?</h2><div class="pick3">${Object.entries(FEELS).map(([f, t]) =>
    `<button data-act="feel" data-f="${f}">${t}</button>`).join('')}</div><p class="note">「あと2〜3回できそう」なら、ちょうどいい重さです。</p></section>`;
}

function finish() {
  const a = db().active;
  const has = (s) => s.done && validSet(s, kindOf(a.entries.find((e) => e.sets.includes(s)).exId));
  const all = a.entries.flatMap((e) => e.sets);
  const ok = all.filter(has).length;
  if (!ok) return toast('完了にチェックを付けたセットがありません');
  if (ok < all.length && !confirm(`完了にしていない${all.length - ok}セットは保存されません。保存しますか?`)) return;
  const w = {
    id: a.editId || a.id, date: a.date, at: a.at, name: a.name.trim(), memo: a.memo.trim(), menuId: a.menuId ?? '',
    // 予定していたセット数も残し、次回の案内に使う
    entries: a.entries.map((e) => ({ exId: e.exId, plan: a.editId ? e.plan || e.sets.length : Math.max(e.plan || 0, e.sets.length), sets: e.sets.filter(has).map(({ w, r, f }) => ({ w: kindOf(e.exId) === 'weight' ? w : null, r, ...(f ? { f } : {}) })) }))
      .filter((e) => e.sets.length),
  };
  db().workouts = [...db().workouts.filter((x) => x.id !== w.id), w].sort(byDate);
  stopRest();
  db().active = null;
  commit();
  ui.day = w.date;
  ui.month = w.date.slice(0, 7) + '-01';
  ui.doneId = w.id;
  location.hash = a.editId ? 'calendar' : 'done';
  toast(a.editId ? '変更を保存しました' : 'トレーニングを保存しました');
}

// ---- メニュー ----
function menusView() {
  return `${top('メニュー')}<div class="pad">
    <ul class="list">${db().menus.map((m) => `<li><a class="row" href="#menu/${encodeURIComponent(m.id)}"><span><b>${esc(m.name || '名前なし')}</b>
      <small>${m.items.map((i) => `${esc(ex(i.exId)?.name)} ${i.sets}セット`).join('、') || '種目が未登録です'}</small></span>${icon('next')}</a></li>`).join('')}</ul>
    ${db().menus.length ? '' : '<p class="empty">メニューは、1回に行う種目の組み合わせです。登録しておくと、すぐに記録を始められます。</p>'}
    <a class="main" href="#templates">おすすめメニューから選ぶ</a>
    <button class="line" data-act="newMenu">自分でメニューを作る</button>
    <a class="line" href="#guides">種目のやり方を見る</a></div>`;
}

function menuView(id) {
  const m = db().menus.find((x) => x.id === id);
  if (!m) return menusView();
  const at = `data-menu="${esc(m.id)}"`;
  return `${top('メニューを編集', backBtn('menus'))}<div class="pad">
    <label>メニュー名<input id="mName" data-menuname="${esc(m.id)}" value="${esc(m.name)}" maxlength="60" placeholder="例: 胸の日"></label>
    ${m.items.map((it, i) => `<section class="card item"><header>${figBtn(it.exId)}<div><h3>${esc(ex(it.exId)?.name)}</h3>${subText(it.exId)}</div></header>
      <div class="btns"><div class="step"><button id="ms-${i}-d" data-act="mSets" ${at} data-i="${i}" data-d="-1" aria-label="セット数を減らす">−</button><output>${it.sets}セット</output>
      <button id="ms-${i}-u" data-act="mSets" ${at} data-i="${i}" data-d="1" aria-label="セット数を増やす">+</button></div>
      <button class="icon" data-act="mMove" ${at} data-i="${i}" data-d="-1" aria-label="上へ移動" ${i ? '' : 'disabled'}>${icon('up')}</button>
      <button class="icon" data-act="mMove" ${at} data-i="${i}" data-d="1" aria-label="下へ移動" ${i < m.items.length - 1 ? '' : 'disabled'}>${icon('down')}</button>
      <button class="icon" data-act="mDel" ${at} data-i="${i}" aria-label="メニューから外す">${icon('close')}</button></div></section>`).join('')
      || '<p class="empty">種目を追加してください。</p>'}
    <button class="line" data-act="pickForMenu" ${at}>種目を追加</button>
    <button class="main" data-act="start" ${at} ${m.items.length ? '' : 'disabled'}>このメニューで開始</button>
    <button class="text" data-act="delMenu" ${at}>メニューを削除</button>
    <p class="note">変更は自動で保存されます。</p></div>`;
}

// ---- カレンダー ----
function calendarView() {
  const first = ui.month, today = ymd();
  const y = parseYmd(first), end = addDays(addMonths(first, 1), -1);
  const map = new Map();
  for (const w of db().workouts) if (w.date >= first && w.date <= end) map.set(w.date, [...(map.get(w.date) || []), w]);
  const cells = [];
  for (let d = weekStart(first); d <= end || cells.length % 7; d = addDays(d, 1)) cells.push(d);
  const day = db().workouts.filter((w) => w.date === ui.day);
  return `${top(`${y.getFullYear()}年${y.getMonth() + 1}月`, iconBtn('month', 'back', '前の月', 'data-d="-1"'), iconBtn('month', 'next', '次の月', 'data-d="1"'))}
  <div class="pad"><p class="sum">この月は <b>${map.size}</b> 日トレーニング${first !== today.slice(0, 7) + '-01' ? '<button class="sub" data-act="today">今日へ</button>' : ''}</p>
    <div class="cal"><div class="wd" aria-hidden="true">${['月', '火', '水', '木', '金', '土', '日'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="grid">${cells.map((d) => {
      if (d < first || d > end) return '<span></span>';
      const ps = partsOf(map.get(d) || []);
      return `<button id="day-${d}" data-act="day" data-date="${d}" class="${map.has(d) ? 'did' : ''} ${d === today ? 'now' : ''}" aria-pressed="${d === ui.day}" aria-label="${dateText(d)} ${ps.join('・')}">
        <span>${parseYmd(d).getDate()}</span><small>${ps.slice(0, 3).map((p) => PART_SHORT[p]).join('')}</small></button>`;
    }).join('')}</div></div>
    <h2>${dateText(ui.day)}</h2>
    ${day.map((w) => workoutCard(w, true)).join('') || `<p class="empty">${ui.day > today ? 'これからの日付です。' : '記録はありません。'}</p>`}
    ${ui.day <= today ? '<button class="line" data-act="addForDay">この日の記録を追加</button>' : ''}</div>`;
}

// ---- グラフ ----
const PERIODS = [['1m', '1か月'], ['3m', '3か月'], ['1y', '1年'], ['all', '全期間']];
const TOTALS = [['volume', '合計重量'], ['sets', 'セット数']];

function graphData() {
  const today = ymd(), ws = db().workouts;
  const used = db().exercises.filter((e) => ws.some((w) => w.entries.some((x) => x.exId === e.id)));
  if (!used.some((e) => e.id === ui.exId)) ui.exId = ws.at(-1)?.entries[0].exId ?? null;
  // 端の棒が途中からの集計にならないよう、週・月の頭から始める
  const from = {
    '1m': weekStart(addMonths(today, -1)), '3m': weekStart(addMonths(today, -3)),
    '1y': addMonths(today, -11).slice(0, 7) + '-01',
  }[ui.period] ?? ws[0]?.date ?? today;
  const unit = from >= addMonths(today, -6) ? 'week' : 'month';
  const metrics = METRICS[kindOf(ui.exId)];
  const metric = metrics.find((m) => m.id === ui.metric) ?? metrics[0];
  return {
    today, from, unit, used, metrics, metric,
    ws: ws.filter((w) => w.date >= from && w.date <= today),
    bars: buckets(ws, kindOf, from, today, unit),
    series: ui.exId ? exerciseSeries(ws, ui.exId, metric, from) : [],
  };
}
const bucketText = (d, unit) => (unit === 'week' ? `${md(d)}〜${md(addDays(d, 6))}` : `${d.slice(0, 4)}年${+d.slice(5, 7)}月`);
const table = (head, rows) => `<details><summary>数値を表で見る</summary><div class="scroll"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

function graphView() {
  if (!db().workouts.length) {
    return `${top('グラフ')}<div class="pad"><p class="empty">トレーニングを記録すると、重さの伸びと運動した量がここに表示されます。</p><a class="main" href="#home">トレーニングを始める</a></div>`;
  }
  const g = graphData();
  const tot = g.ws.reduce((a, w) => { const t = workoutTotals(w, kindOf); return { sets: a.sets + t.sets, volume: a.volume + t.volume }; }, { sets: 0, volume: 0 });
  const u = ui.total === 'volume' ? 'kg' : 'セット';
  const best = g.series.length ? g.series.reduce((a, b) => (b.v > a.v ? b : a)) : null;
  const diff = g.series.length > 1 ? g.series.at(-1).v - g.series[0].v : null;
  return `${top('グラフ')}<div class="pad">
    ${seg('period', PERIODS, ui.period, '期間')}
    <div class="tiles"><div><small>日数</small><b>${new Set(g.ws.map((w) => w.date)).size}<i>日</i></b></div>
      <div><small>セット数</small><b>${fmt(tot.sets)}</b></div>
      <div><small>合計重量</small><b>${tot.volume >= 10000 ? `${fmt(tot.volume / 1000)}<i>t</i>` : `${fmt(tot.volume, 0)}<i>kg</i>`}</b></div></div>
    <section class="card"><h2>種目の伸び</h2>
      <label class="sr" for="gEx">種目</label><select id="gEx">${PARTS.map((p) => {
        const list = g.used.filter((e) => e.part === p);
        return list.length ? `<optgroup label="${p}">${options(list.map((e) => [e.id, e.name]), ui.exId)}</optgroup>` : '';
      }).join('')}</select>
      ${seg('metric', g.metrics.map((m) => [m.id, m.name]), g.metric.id, '指標')}
      ${best ? `<p class="find">最高 <b>${fmt(best.v)}${g.metric.unit}</b>(${md(best.d)})${diff !== null ? `、期間の最初から <b>${diff > 0 ? '+' : ''}${fmt(diff)}${g.metric.unit}</b>` : ''}</p>
      <div class="chart" id="lineChart"></div>
      ${g.series.length === 1 ? '<p class="note">次に同じ種目を記録すると、線でつながって伸びが分かります。</p>' : ''}
      ${g.metric.help ? `<p class="note">${g.metric.help}</p>` : ''}
      ${table(['日付', `${g.metric.name}(${g.metric.unit})`], [...g.series].reverse().map((p) => [p.d.replaceAll('-', '/'), fmt(p.v)]))}`
      : '<p class="empty">この期間の記録はありません。</p>'}</section>
    <section class="card"><h2>${g.unit === 'week' ? '週' : '月'}ごとの合計</h2>
      ${seg('total', TOTALS, ui.total, '集計する値')}
      ${g.bars.some((b) => b[ui.total] > 0) ? `<div class="chart" id="barChart"></div>
      ${table([g.unit === 'week' ? '週' : '月', `${ui.total === 'volume' ? '合計重量' : 'セット数'}(${u})`], [...g.bars].reverse().map((b) => [bucketText(b.d, g.unit), fmt(b[ui.total], 0)]))}`
      : `<p class="empty">この期間に${ui.total === 'volume' ? '重量を使った' : ''}記録はありません。</p>`}</section></div>`;
}

function drawCharts() {
  const line = $('#lineChart'), bars = $('#barChart');
  if (!line && !bars) return;
  const g = graphData();
  const long = g.from < addMonths(g.today, -12);
  if (line) {
    drawChart(line, g.series, {
      type: 'line', label: `${ex(ui.exId).name}の${g.metric.name}の推移`,
      value: (v) => fmt(v) + g.metric.unit, tick: (v) => fmt(v, 2),
      date: (d) => dateText(d, long), axisDate: (d) => (long ? d.slice(2, 7).replace('-', '/') : md(d)),
    });
  }
  if (bars) {
    const u = ui.total === 'volume' ? 'kg' : 'セット';
    drawChart(bars, g.bars.map((b) => ({ d: b.d, v: b[ui.total] })), {
      type: 'bar', label: `${g.unit === 'week' ? '週' : '月'}ごとの${ui.total === 'volume' ? '合計重量' : 'セット数'}`,
      value: (v) => fmt(v, 0) + u, tick: (v) => fmt(v),
      date: (d) => bucketText(d, g.unit),
      axisDate: (d) => (g.unit === 'week' ? md(d) : long ? d.slice(2, 7).replace('-', '/') : `${+d.slice(5, 7)}月`),
    });
  }
}

// ---- 設定 ----
function settingsView() {
  const list = db().exercises.filter((e) => !e.hidden);
  return `${top('設定', backBtn('home'))}<div class="pad">
    <h2>バックアップ</h2>
    <p>記録はこの端末のブラウザ内だけに保存されています。機種変更やブラウザのデータ削除に備えて、ときどきファイルに保存してください。</p>
    <p class="note">最後のバックアップ: ${db().lastBackup ? dateText(db().lastBackup, true) : 'まだありません'}</p>
    <div class="btns wide"><button class="main" data-act="export">ファイルに保存</button><button class="line" data-act="import">ファイルから復元</button></div>
    <h2>重さを増やす幅</h2>
    <p>+ / − で変わる量と、次に勧める重さの増やし方です。種目ごとに変えるときは、下の種目を押します。</p>
    <label>ダンベル(片手)<select id="dbStepSel">${options(STEPS.map((s) => [s, `${s}kg`]), db().dbStep)}</select></label>
    <label>バーベル・マシン・自分で作った種目<select id="stepSel">${options(STEPS.map((s) => [s, `${s}kg`]), db().step)}</select></label>
    <h2>休憩タイマー</h2>
    <label>セットの間の休憩<select id="restSel">${options(RESTS.map((s) => [s, s ? `${Math.floor(s / 60)}分${s % 60 ? `${s % 60}秒` : ''}` : '使わない']), db().rest)}</select></label>
    <label>終わったときの音<select id="soundSel">${options([['on', '鳴らす'], ['off', '鳴らさない']], db().sound ? 'on' : 'off')}</select></label>
    <p class="note">休憩中は画面が自動で消えないようにします。自分で画面を消したり、ほかのアプリに切り替えたりしている間は鳴りません。</p>
    <h2>種目</h2>
    <button class="line" data-act="newEx">新しい種目を作る</button>
    ${PARTS.map((p) => {
      const es = list.filter((e) => e.part === p);
      return es.length ? `<h3 class="part">${p}</h3><ul class="list">${es.map((e) => `<li><button class="row" data-act="editEx" data-id="${esc(e.id)}"><span><b>${esc(e.name)}</b><small>${KINDS[e.kind]}</small></span>${icon('next')}</button></li>`).join('')}</ul>` : '';
    }).join('')}</div>`;
}

async function exportData() {
  const today = ymd();
  const file = new File([JSON.stringify({ ...db(), lastBackup: today })], `kintore-${today}.json`, { type: 'application/json' });
  if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) {
      if (e.name === 'AbortError') return;
      download(file);
    }
  } else download(file);
  db().lastBackup = today;
  commit();
  render();
}
function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function importData(file) {
  try {
    const next = normalize(JSON.parse(await file.text()));
    if (!confirm(`バックアップの記録${next.workouts.length}件に置き換えます。今この端末にある記録${db().workouts.length}件は消えます。復元しますか?`)) return;
    stopRest();
    const before = store.data;
    store.data = next;
    if (!save()) { store.data = before; return toast('保存できませんでした。端末の空き容量を確認してください'); }
    render();
    toast('バックアップから復元しました');
  } catch (e) {
    toast(e instanceof SyntaxError ? 'ファイルを読み取れませんでした' : e.message);
  }
}

// ---- 種目の選択・編集ダイアログ ----
let onPick = null;
function openPicker(fn, label = '追加') {
  onPick = fn;
  ui.pickLabel = label;
  ui.pickFilter = 'all';
  picker.innerHTML = `<header class="top"><h1>種目を選ぶ</h1>${iconBtn('closePicker', 'close', '閉じる')}</header>
    <div class="pad"><label class="sr" for="q">種目を検索</label><input id="q" type="search" placeholder="種目名や部位で検索" autocomplete="off">
    ${chips('pickFilter')}<div id="exList"></div><button class="line" data-act="newEx">新しい種目を作る</button></div>`;
  listExercises();
  if (!picker.open) picker.showModal();
  picker.scrollTop = 0;
}
function listExercises() {
  $('#exList').innerHTML = byPart(findEx($('#q').value, ui.pickFilter), (es) => `<ul class="list">${es.map((e) => pickRow(e, ui.pickLabel)).join('')}</ul>`)
    || '<p class="empty">見つかりませんでした。下のボタンから作れます。</p>';
}

const pickRow = (e, label, attrs = '') => `<li class="with">${figBtn(e.id)}<button class="row" data-act="${attrs ? 'swapTo' : 'pick'}" data-id="${esc(e.id)}" ${attrs}><span><b>${esc(e.name)}</b>${subText(e.id)}</span><i class="plus">${label}</i></button></li>`;
// 代わりの種目: 似た動き、同じ部位の順に出す
function openSwap(ei) {
  const now = db().active.entries[ei], x = ex(now.exId), used = new Set(db().active.entries.map((e) => e.exId));
  const same = easyFirst(db().exercises.filter((e) => !e.hidden && !used.has(e.id) && (e.part === x.part || isSimilar(e.id, x.id))));
  const near = same.filter((e) => isSimilar(e.id, x.id)), rest = same.filter((e) => !near.includes(e));
  const list = (t, es) => (es.length ? `<h3 class="part">${t}</h3><ul class="list">${es.map((e) => pickRow(e, '入れ替える', `data-e="${ei}"`)).join('')}</ul>` : '');
  picker.innerHTML = `<header class="top"><h1>代わりの種目</h1>${iconBtn('closePicker', 'close', '閉じる')}</header>
    <div class="pad"><p class="note">「${esc(x.name)}」の代わりを選びます。今回だけ入れ替わり、メニューは変わりません。${now.sets.some((s) => s.done) ? '完了したセットは残し、残りのセットだけを入れ替えます。' : ''}</p>
    ${list('似た動き', near)}${list('同じ部位', rest)}${same.length ? '' : '<p class="empty">同じ部位の種目がほかにありません。</p>'}
    <button class="line" data-act="swapAny" data-e="${ei}">すべての種目から選ぶ</button></div>`;
  if (!picker.open) picker.showModal();
  picker.scrollTop = 0;
}
function swap(ei, id) {
  const a = db().active, now = a.entries[ei];
  if (a.entries.some((e) => e.exId === id)) return toast('すでに追加されています');
  const done = now.sets.filter((s) => s.done), left = now.sets.length - done.length;
  const next = { exId: id, sets: makeSets(id, left, a.date) };
  if (done.length) {
    // 予定していたセット数を残し、次回「全部できた」と扱わないようにする
    now.plan = Math.max(now.plan || 0, now.sets.length);
    now.sets = done;
    a.entries.splice(ei + 1, 0, next);
    if (a.step) a.cur = ei + 1;
  } else a.entries[ei] = next;
  redraw();
  toast(`${ex(id).name}に入れ替えました`);
}

// 種目の検索と絞り込み(種目選びと、やり方一覧で使う)
const FILTERS = [['all', 'すべて'], ['easy', '初心者向け'], ['free', '道具なし'], ['machine', 'マシン'], ['weight', 'ダンベル・バーベル']];
const chips = (key) => `<div class="chips" role="group" aria-label="絞り込み">${FILTERS.map(([v, t]) =>
  `<button data-act="filter" data-key="${key}" data-v="${v}" aria-pressed="${ui[key] === v}">${t}</button>`).join('')}</div>`;
function findEx(q, filter) {
  const key = (s) => s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
  const word = key(q.trim());
  const fits = (id) => {
    const g = gearOf(id);
    return filter === 'all' || (filter === 'easy' ? isEasy(id) : filter === 'weight' ? g === GEAR.dumbbell || g === GEAR.barbell : g !== null && g === GEAR[filter]);
  };
  return easyFirst(db().exercises.filter((e) => !e.hidden && fits(e.id) && key(`${e.name} ${e.part} ${GUIDE[e.id]?.m ?? ''}`).includes(word)));
}
const byPart = (list, html) => PARTS.map((p) => {
  const es = list.filter((e) => e.part === p);
  return es.length ? `<h3 class="part">${p}</h3>${html(es)}` : '';
}).join('');
function openExForm(id) {
  const e = ex(id), recorded = e && db().workouts.concat(db().active ?? []).some((w) => w.entries.some((x) => x.exId === id));
  const typed = $('#q', picker)?.value.trim() ?? '';
  picker.innerHTML = `<header class="top"><h1>${e ? '種目を編集' : '新しい種目'}</h1>${iconBtn('closePicker', 'close', '閉じる')}</header>
    <form class="pad" id="exForm" data-id="${esc(id ?? '')}"><label>種目名<input id="exName" value="${esc(e?.name ?? typed)}" maxlength="60" required></label>
    <label>部位<select id="exPart">${options(PARTS.map((p) => [p, p]), e?.part ?? '胸')}</select></label>
    <label>記録のしかた<select id="exKind" ${recorded ? 'disabled' : ''}>${options(Object.entries(KINDS), e?.kind ?? 'weight')}</select></label>
    ${recorded ? '<p class="note">記録がある種目の記録のしかたは変えられません。</p>' : ''}
    <label>重さを増やす幅(重量を記録する種目のみ)<select id="exStep">${options([['', `自動(${id ? autoStep(id) : db().step}kg)`], ...STEPS.map((s) => [s, `${s}kg`])], e?.step ?? '')}</select></label>
    <label>やり方のメモ<textarea id="exNote" rows="3" maxlength="1000" placeholder="マシンの設定や意識することなど">${esc(e?.note ?? '')}</textarea></label>
    <button class="main">保存</button>${e ? `<button type="button" class="text" data-act="delEx" data-id="${esc(id)}">種目を削除</button>` : ''}</form>`;
  if (!picker.open) picker.showModal();
}

// ---- 種目のやり方 ----
const figBtn = (id) => `<button class="figbtn" data-act="guide" data-id="${esc(id)}" aria-label="${esc(ex(id)?.name)}のやり方">${thumbBox(id)}<span>やり方</span></button>`;
const subText = (id) => (GUIDE[id] ? `<small>${isEasy(id) ? '<em class="easy">初心者向け</em>' : ''}${gearOf(id).name}・${GUIDE[id].m}</small>` : '');
const easyFirst = (list) => [...list].sort((a, b) => isEasy(b.id) - isEasy(a.id));
function guidesView() {
  return `${top('種目のやり方', backBtn('menus'))}<div class="pad">
    <label class="sr" for="gq">種目を検索</label><input id="gq" type="search" placeholder="種目名や部位で検索" autocomplete="off" value="${esc(ui.guideQ)}">
    ${chips('guideFilter')}
    <details class="card before"><summary>はじめる前に読む</summary><ul class="dots">${BASICS.map((t) => `<li>${t}</li>`).join('')}</ul></details>
    <div id="guideList">${guideList()}</div></div>`;
}
const guideList = () => byPart(findEx(ui.guideQ, ui.guideFilter), (es) => `<ul class="gallery">${es.map((e) => `<li><button class="gcard" data-act="guide" data-id="${esc(e.id)}">${thumb(e.id) || `<span class="nofig">${icon('home')}</span>`}<b>${esc(e.name)}</b>${subText(e.id)}</button></li>`).join('')}</ul>`)
  || '<p class="empty">当てはまる種目がありません。</p>';
function openGuide(id) {
  const g = GUIDE[id], e = ex(id) ?? { name: g.name, note: '' }, gear = gearOf(id);
  const items = (tag, cls, list) => `<${tag} class="${cls}">${list.map((t) => `<li>${t}</li>`).join('')}</${tag}>`;
  guide.innerHTML = `<header class="top"><h1>${esc(e.name)}</h1>${iconBtn('closeGuide', 'close', '閉じる')}</header>
    <div class="pad">${g ? `${figure(id)}<dl class="facts"><div><dt>主に使う筋肉</dt><dd>${g.m}</dd></div><div><dt>道具</dt><dd>${gear.name}</dd></div></dl>
      ${ex(id)?.kind === 'weight' ? `<section class="card"><h2>重さの目安</h2><p>${gear.first} ${gear.rule}</p></section>` : ''}
      ${SETUP[id] ? `<section class="card"><h2>マシンの探し方と合わせ方</h2><p>${SETUP[id].f}</p><p>${SETUP[id].a}</p></section>` : ''}
      <section class="card"><h2>手順</h2>${items('ol', 'steps', g.s)}</section>
      <section class="card"><h2>コツ</h2>${items('ul', 'dots', g.t)}</section>
      <section class="card"><h2>注意</h2>${items('ul', 'dots', g.c)}</section>`
      : e.note ? '' : '<p class="empty">自分で作った種目のやり方は、下のボタンからメモに書いておけます。</p>'}
    ${e.note ? `<section class="card"><h2>自分のメモ</h2><p class="own">${esc(e.note)}</p></section>` : ''}
    <a class="line" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=${encodeURIComponent(e.name + ' やり方')}">YouTubeで動画を探す</a>
    ${ex(id) ? `<button class="line" data-act="noteEx" data-id="${esc(id)}">${ex(id).kind === 'weight' ? 'メモ・増やす幅を編集' : e.note ? 'メモを編集' : '自分のメモを書く'}</button>` : ''}</div>`;
  if (!guide.open) guide.showModal();
  guide.scrollTop = 0;
}

// ---- 操作 ----
const entry = (d) => db().active.entries[d.e];
const menuOf = (d) => db().menus.find((m) => m.id === d.menu);
const redraw = () => { commit(); render(); };

const acts = {
  welcome(d) { addTemplate(d.t); redraw(); toast('メニューを用意しました。図を押すとやり方が見られます'); },
  skipWelcome() { db().welcomed = true; acts.newMenu(); },
  addTemplate(d) { addTemplate(d.t); redraw(); toast('メニューに追加しました'); },
  start: (d) => start(d.menu ? menuOf(d) : null),
  step(d) {
    const s = entry(d).sets[d.s], by = d.k === 'w' ? stepOf(entry(d).exId) : kindOf(entry(d).exId) === 'time' ? 5 : 1;
    s[d.k] = Math.min(99999, Math.max(0, Math.round(((s[d.k] ?? 0) + by * d.d) * 100) / 100));
    $(`#f-${d.e}-${d.s}-${d.k}`).value = s[d.k];
    commit();
  },
  done(d) {
    const s = entry(d).sets[d.s], k = kindOf(entry(d).exId);
    if (!s.done && !validSet(s, k)) return toast(k === 'weight' && s.w === null ? '重さを入れてください' : k === 'time' ? '時間を入力してください' : '回数を入力してください');
    s.done = !s.done;
    delete s.f;
    if (db().active.step && s.done) { db().active.last = [+d.e, +d.s]; scrollTo(0, 0); }
    // まだ重さを入れていない残りのセットには、同じ重さを入れておく
    if (s.done && k === 'weight') for (const x of entry(d).sets) if (!x.done) x.w ??= s.w;
    redraw();
    // 慣れるまでは、次に何をするかを知らせる
    const a = db().active;
    if (a.editId) return;
    const more = a.entries.some((e) => e.sets.some((x) => !x.done));
    if (s.done && more && db().rest) return startRest(db().rest);
    stopRest();
    if (s.done && !(a.step && !more) && db().workouts.length < 5) toast(more ? 'いいですね。1〜2分休んで次のセットへ' : '全部終わりました。下のボタンで保存しましょう');
  },
  addSet(d) { const ss = entry(d).sets, l = ss.at(-1); ss.push({ w: l?.w ?? null, r: l?.r ?? null }); redraw(); },
  delSet(d) {
    const ss = entry(d).sets;
    if (ss.at(-1).done && !confirm('完了済みのセットを削除しますか?')) return;
    ss.pop();
    redraw();
  },
  delEntry(d) {
    if (entry(d).sets.some((s) => s.done) && !confirm('この種目には完了済みのセットがあります。外しますか?')) return;
    db().active.entries.splice(d.e, 1);
    redraw();
  },
  mode(d) { db().mode = d.v; db().active.step = d.v === 'step'; if (d.v === 'step') db().active.cur = nextOpen(db().active, -1); redraw(); scrollTo(0, 0); },
  warm() { db().active.warm = true; redraw(); scrollTo(0, 0); },
  goto(d) { db().active.cur = +d.e; db().active.last = null; redraw(); scrollTo(0, 0); },
  quick(d) { entry(d).sets[d.s].w = +d.v; redraw(); },
  feel(d) {
    const a = db().active, e = a.entries[a.last[0]], s = e.sets[a.last[1]], w = nextWeight(s.w, d.f, stepOf(e.exId));
    s.f = d.f;
    const left = e.sets.filter((x) => !x.done);
    for (const x of left) x.w = w;
    redraw();
    toast(!left.length ? '次回の案内に使います' : w === s.w ? 'このままの重さで続けましょう' : `次のセットを${fmt(w, 2)}kgにしました`);
  },
  undo(d) { const s = entry(d).sets.findLast((x) => x.done); delete s.done; delete s.f; db().active.last = null; stopRest(); redraw(); },
  later(d) {
    const a = db().active, [e] = a.entries.splice(d.e, 1);
    a.entries.push(e);
    a.last = null;
    a.cur = nextOpen(a, +d.e - 1);
    redraw();
    scrollTo(0, 0);
    toast(`${ex(e.exId).name}は最後に回しました`);
  },
  swap: (d) => openSwap(+d.e),
  swapTo(d) { picker.close(); swap(+d.e, d.id); },
  swapAny: (d) => openPicker((id) => swap(+d.e, id), '入れ替える'),
  backupLater() { db().backupLater = addDays(ymd(), 7); redraw(); toast('1週間後にもう一度お知らせします'); },
  pickForWorkout() {
    openPicker((id) => {
      const a = db().active;
      if (a.entries.some((e) => e.exId === id)) return toast('すでに追加されています');
      a.entries.push({ exId: id, sets: makeSets(id, null, a.date) });
      redraw();
    });
  },
  finish,
  discard() {
    const a = db().active;
    if (!confirm(a.editId ? '変更を保存せずに戻りますか?' : 'この記録を破棄しますか? 元に戻せません。')) return;
    stopRest();
    db().active = null;
    commit();
    location.hash = a.editId ? 'calendar' : 'home';
  },
  newMenu() {
    const m = { id: newId(), name: '', items: [] };
    db().menus.push(m);
    commit();
    location.hash = 'menu/' + m.id;
  },
  mSets(d) { const it = menuOf(d).items[d.i]; it.sets = Math.min(20, Math.max(1, it.sets + +d.d)); redraw(); },
  mMove(d) { const l = menuOf(d).items, [x] = l.splice(d.i, 1); l.splice(+d.i + +d.d, 0, x); redraw(); },
  mDel(d) { menuOf(d).items.splice(d.i, 1); redraw(); },
  pickForMenu(d) {
    openPicker((id) => {
      const m = menuOf(d);
      if (m.items.some((i) => i.exId === id)) return toast('すでに追加されています');
      m.items.push({ exId: id, sets: 3 });
      redraw();
    });
  },
  delMenu(d) {
    if (!confirm('このメニューを削除しますか? 過去の記録は残ります。')) return;
    db().menus = db().menus.filter((m) => m.id !== d.menu);
    commit();
    location.hash = 'menus';
  },
  month(d) { ui.month = addMonths(ui.month, +d.d); render(); },
  today() { ui.day = ymd(); ui.month = ui.day.slice(0, 7) + '-01'; render(); },
  day(d) { ui.day = d.date; render(); },
  addForDay: () => start(null, ui.day),
  editWorkout(d) {
    if (db().active) { toast('記録の途中のトレーニングを先に終えてください'); location.hash = 'workout'; return; }
    const w = structuredClone(db().workouts.find((x) => x.id === d.id));
    for (const e of w.entries) for (const s of e.sets) s.done = true;
    db().active = { ...w, editId: w.id };
    commit();
    location.hash = 'workout';
  },
  delWorkout(d) {
    if (!confirm('この日の記録を削除しますか? 元に戻せません。')) return;
    db().workouts = db().workouts.filter((w) => w.id !== d.id);
    if (db().active?.editId === d.id) db().active = null;
    redraw();
  },
  rest: (d) => addRest(+d.d),
  restEnd: () => stopRest(),
  filter(d) {
    ui[d.key] = d.v;
    for (const b of document.querySelectorAll(`[data-act=filter][data-key=${d.key}]`)) b.setAttribute('aria-pressed', b.dataset.v === d.v);
    if (d.key === 'pickFilter') listExercises(); else $('#guideList').innerHTML = guideList();
  },
  seg(d) { ui[d.key] = d.v; render(); },
  export: exportData,
  import: () => $('#importFile').click(),
  closePicker: () => picker.close(),
  closeGuide: () => guide.close(),
  guide: (d) => openGuide(d.id),
  noteEx(d) { guide.close(); onPick = null; openExForm(d.id); $('#exNote').focus(); },
  pick(d) { picker.close(); onPick?.(d.id); },
  newEx: () => openExForm(),
  editEx(d) { onPick = null; openExForm(d.id); },
  delEx(d) {
    if (!confirm('この種目を一覧とメニューから外しますか? 過去の記録は残ります。')) return;
    ex(d.id).hidden = true;
    for (const m of db().menus) m.items = m.items.filter((i) => i.exId !== d.id);
    picker.close();
    redraw();
  },
};

document.addEventListener('click', (e) => {
  hideToast(); // 次の操作をしたら、前のお知らせは消す
  const b = e.target.closest('[data-act]');
  if (b) acts[b.dataset.act](b.dataset);
  else if (e.target === picker || e.target === guide) e.target.close();
});
picker.addEventListener('close', () => { if (route()[0] === 'settings') onPick = null; });

document.addEventListener('input', (e) => {
  const t = e.target, d = t.dataset;
  if ('set' in d) {
    const s = entry(d).sets[d.s];
    s[d.k] = d.k === 'r' && num(t.value) !== null ? Math.round(num(t.value)) : num(t.value);
    commit();
  } else if (d.w === 'name' || d.w === 'memo') { db().active[d.w] = t.value; commit(); }
  else if (d.menuname) { db().menus.find((m) => m.id === d.menuname).name = t.value; commit(); }
  else if (t.id === 'q') listExercises();
  else if (t.id === 'gq') { ui.guideQ = t.value; $('#guideList').innerHTML = guideList(); }
});
document.addEventListener('change', (e) => {
  const t = e.target, d = t.dataset;
  if ('set' in d) {
    // 入力の確定時に表示を実際の保存値へそろえ、無効になった完了は外す
    const s = entry(d).sets[d.s];
    t.value = s[d.k] ?? '';
    if (s.done && !validSet(s, kindOf(entry(d).exId))) {
      delete s.done;
      t.closest('.set').classList.remove('done');
      $(`#done-${d.e}-${d.s}`).setAttribute('aria-pressed', 'false');
      commit();
    }
  } else if (d.w === 'date') {
    if (isYmd(t.value) && t.value <= ymd()) { db().active.date = t.value; redraw(); } else t.value = db().active.date;
  } else if (t.id === 'gEx') { ui.exId = t.value; render(); }
  else if (t.id === 'stepSel') { db().step = Number(t.value); commit(); }
  else if (t.id === 'dbStepSel') { db().dbStep = Number(t.value); commit(); }
  else if (t.id === 'restSel') { db().rest = Number(t.value); commit(); }
  else if (t.id === 'soundSel') { db().sound = t.value === 'on'; commit(); }
  else if (t.id === 'importFile' && t.files[0]) { importData(t.files[0]); t.value = ''; }
});
document.addEventListener('focusin', (e) => { if ('set' in e.target.dataset) e.target.select(); });
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'exForm') return;
  e.preventDefault();
  const name = $('#exName').value.trim(), id = e.target.dataset.id;
  if (!name) return toast('種目名を入力してください');
  if (db().exercises.some((x) => !x.hidden && x.id !== id && x.name === name)) return toast('同じ名前の種目があります');
  const v = { name, part: $('#exPart').value, kind: $('#exKind').value, note: $('#exNote').value.trim(), step: Number($('#exStep').value) || null };
  const target = ex(id) ?? { id: newId(), hidden: false };
  if (!ex(id)) db().exercises.push(target);
  Object.assign(target, v);
  picker.close();
  if (!id && onPick) onPick(target.id);
  redraw();
});

// ---- 画面の切り替え ----
const TABS = [['home', '記録'], ['menus', 'メニュー'], ['calendar', 'カレンダー'], ['graph', 'グラフ']];
const VIEWS = { home: homeView, workout: workoutView, menus: menusView, menu: menuView, calendar: calendarView, graph: graphView, settings: settingsView, guides: guidesView, templates: templatesView, help: helpView, done: doneView, gym: gymView };
function route() {
  const [name, arg = ''] = location.hash.slice(1).split('/');
  return Object.hasOwn(VIEWS, name) ? [name, decodeURIComponent(arg)] : ['home', ''];
}
function render() {
  const [name, arg] = route();
  const focus = document.activeElement?.id;
  view.innerHTML = VIEWS[name](arg);
  view.dataset.view = name;
  const tab = { workout: 'home', settings: 'home', menu: 'menus', guides: 'menus', templates: 'menus', help: 'home', done: 'home', gym: 'home' }[name] ?? name;
  $('#tabs').innerHTML = TABS.map(([id, t]) => `<a href="#${id}" ${id === tab ? 'aria-current="page"' : ''}>${icon(id)}<span>${t}</span></a>`).join('');
  if (name === 'graph') drawCharts();
  const el = focus && document.getElementById(focus);
  if (el && el.tagName === 'BUTTON') el.focus({ preventScroll: true });
}

addEventListener('hashchange', () => { for (const d of [guide, picker]) if (d.open) d.close(); render(); scrollTo(0, 0); });
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; drawCharts(); } });
// 日付をまたいで開いたままでも「今日」を更新する
let shown = ymd();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && shown !== ymd()) { shown = ymd(); acts.today(); }
});

load();
onExternalChange(render);
render();
initRest({
  save(t) { if (db().active && (db().active.restUntil || 0) !== t) { db().active.restUntil = t; commit(); } },
  ended: () => toast('休憩おわり。次のセットを始めましょう'),
  sound: () => db().sound,
}, db().active?.restUntil ?? 0);
if (store.warning) toast(store.warning);
navigator.storage?.persist?.();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
