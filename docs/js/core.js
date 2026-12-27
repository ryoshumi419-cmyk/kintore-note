// 画面に依存しない計算・データ整形。tests/ から Node でも読み込む。

export const PARTS = ['胸', '背中', '脚', '肩', '腕', '腹', 'その他'];
export const PART_SHORT = { 胸: '胸', 背中: '背', 脚: '脚', 肩: '肩', 腕: '腕', 腹: '腹', その他: '他' };
export const KINDS = { weight: '重量 × 回数', body: '回数のみ(自重)', time: '時間(秒)' };
export const STEPS = [1, 1.25, 2, 2.5, 5];

let seq = 0;
export const newId = () =>
  Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 7);

// ---- 日付(すべて端末の現地日付 'YYYY-MM-DD') ----
export function ymd(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function addMonths(s, n) {
  const d = parseYmd(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return ymd(d);
}
export const weekStart = (s) => addDays(s, -((parseYmd(s).getDay() + 6) % 7)); // 月曜始まり
export function isYmd(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
}

// ---- 数値 ----
// 入力欄の文字列を0以上の数値にする。全角数字も可。数値でなければ null。
export function num(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).normalize('NFKC').replace(',', '.').trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Math.min(Math.round(Number(s) * 100) / 100, 99999);
}
export const fmt = (n, digits = 1) =>
  Number(n).toLocaleString('ja-JP', { maximumFractionDigits: digits });

// ---- トレーニングの計算 ----
// Epley式。1回だけ挙げた重量はそのまま1RMとする。
export const e1rm = (w, r) => (r <= 0 ? 0 : r === 1 ? w : w * (1 + r / 30));

export const validSet = (s, kind) => s.r > 0 && (kind !== 'weight' || s.w !== null);
export const setVolume = (s, kind) => (kind === 'weight' ? (s.w || 0) * (s.r || 0) : 0);
// 自己ベスト判定に使う値
export const setScore = (s, kind) => (kind === 'weight' ? e1rm(s.w || 0, s.r || 0) : s.r || 0);

export function setText(s, kind) {
  if (kind === 'weight') return `${fmt(s.w ?? 0, 2)}kg×${fmt(s.r ?? 0)}`;
  return `${fmt(s.r ?? 0)}${kind === 'time' ? '秒' : '回'}`;
}

export const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at);

// その日以前で最後にその種目を行ったときの記録
export function previousEntry(workouts, exId, date, excludeId) {
  let hit = null;
  for (const w of workouts) {
    if (w.id === excludeId || w.date > date) continue;
    const e = w.entries.find((x) => x.exId === exId);
    if (e && (!hit || byDate(hit.workout, w) < 0)) hit = { workout: w, sets: e.sets };
  }
  return hit;
}

export function bestScore(workouts, exId, kind, date, excludeId) {
  let best = 0;
  for (const w of workouts) {
    if (w.id === excludeId || w.date > date) continue;
    for (const e of w.entries) {
      if (e.exId === exId) for (const s of e.sets) best = Math.max(best, setScore(s, kind));
    }
  }
  return best;
}

// 種目を初めて行うときに入れておく回数・秒数
export const goalOf = (kind) => (kind === 'time' ? 20 : 10);

// 前回の結果から、今日の目標を一言で返す
export function advice(prev, kind, step) {
  const goal = goalOf(kind), ok = prev.every((s) => s.r >= goal);
  if (kind === 'weight') {
    const top = Math.max(...prev.map((s) => s.w || 0));
    return ok ? `前回は全セット${goal}回できました。今日は${fmt(top + step, 2)}kgに挑戦してみましょう。`
      : `前回と同じ重さで、全セット${goal}回をめざしましょう。`;
  }
  const unit = kind === 'time' ? '秒' : '回';
  return ok ? `前回より少しだけ、${unit}数を増やしてみましょう。` : `まずは全セット${goal}${unit}をめざしましょう。`;
}

// 次に行うメニュー: いちばん長く行っていないもの。まだ行っていないものを優先する
export function nextMenu(menus, workouts) {
  const last = (m) => workouts.findLastIndex((w) => w.name === m.name);
  return menus.filter((m) => m.items.length).reduce((a, m) => (!a || last(m) < last(a) ? m : a), null);
}

export const METRICS = {
  weight: [
    { id: 'max', name: '最大重量', unit: 'kg', help: 'その日に持ち上げた、いちばん重い重さです。', of: (ss) => Math.max(...ss.map((s) => s.w || 0)) },
    { id: 'rm', name: '限界の目安', unit: 'kg', help: '1回だけ持ち上げられる重さの推定値(1RM)です。重さ ×(1 + 回数 ÷ 30)で計算します。', of: (ss) => Math.max(...ss.map((s) => e1rm(s.w || 0, s.r))) },
    { id: 'vol', name: '合計重量', unit: 'kg', help: '重さ × 回数を全部足したもので、運動した量の目安です。', of: (ss) => ss.reduce((a, s) => a + (s.w || 0) * s.r, 0) },
  ],
  body: [
    { id: 'max', name: '最大回数', unit: '回', of: (ss) => Math.max(...ss.map((s) => s.r)) },
    { id: 'vol', name: '合計回数', unit: '回', of: (ss) => ss.reduce((a, s) => a + s.r, 0) },
  ],
  time: [
    { id: 'max', name: '最長時間', unit: '秒', of: (ss) => Math.max(...ss.map((s) => s.r)) },
    { id: 'vol', name: '合計時間', unit: '秒', of: (ss) => ss.reduce((a, s) => a + s.r, 0) },
  ],
};

// 種目の推移。同じ日に複数回行っていれば1点にまとめる。
export function exerciseSeries(workouts, exId, metric, from = '') {
  const days = new Map();
  for (const w of workouts) {
    if (w.date < from) continue;
    for (const e of w.entries) {
      if (e.exId === exId && e.sets.length) days.set(w.date, [...(days.get(w.date) || []), ...e.sets]);
    }
  }
  return [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, ss]) => ({ d, v: metric.of(ss) }));
}

export function workoutTotals(w, kindOf) {
  let sets = 0, volume = 0;
  for (const e of w.entries) {
    for (const s of e.sets) { sets++; volume += setVolume(s, kindOf(e.exId)); }
  }
  return { sets, volume };
}

// 週または月ごとの合計。記録のない期間も0として並べる。
export function buckets(workouts, kindOf, from, to, unit) {
  const key = (d) => (unit === 'week' ? weekStart(d) : d.slice(0, 7) + '-01');
  const next = (d) => (unit === 'week' ? addDays(d, 7) : addMonths(d, 1));
  const out = [];
  for (let k = key(from); k <= to; k = next(k)) out.push({ d: k, volume: 0, sets: 0 });
  const at = new Map(out.map((b) => [b.d, b]));
  for (const w of workouts) {
    if (w.date < from || w.date > to) continue;
    const b = at.get(key(w.date));
    const t = workoutTotals(w, kindOf);
    b.volume += t.volume;
    b.sets += t.sets;
  }
  return out;
}

export function niceTicks(min, max, count = 4) {
  if (max <= min) max = min + 1;
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-9);
  const out = [];
  for (let i = Math.floor(min / step + 1e-9); ; i++) {
    out.push(Math.round(i * step * 1e6) / 1e6);
    if (i * step >= max - 1e-9) return out;
  }
}

// ---- 初期データとバックアップの検証 ----
const SEED = {
  胸: ['ベンチプレス', 'インクラインベンチプレス', 'ダンベルプレス', 'ダンベルフライ', 'チェストプレス', '腕立て伏せ:body'],
  背中: ['デッドリフト', 'ラットプルダウン', 'ベントオーバーロウ', 'シーテッドロウ', '懸垂:body'],
  脚: ['スクワット', 'レッグプレス', 'レッグエクステンション', 'レッグカール', 'カーフレイズ'],
  肩: ['ショルダープレス', 'サイドレイズ', 'リアレイズ'],
  腕: ['アームカール', 'ハンマーカール', 'トライセプスプレスダウン', 'ディップス:body'],
  腹: ['クランチ:body', 'レッグレイズ:body', 'プランク:time'],
};

// 版2で追加した種目。以前の保存データにも normalize で加える
const ADDED = [['x26', '自重スクワット', '脚'], ['x27', 'ヒップリフト', '脚'], ['x28', 'ひざつき腕立て伏せ', '胸']]
  .map(([id, name, part]) => ({ id, name, part, kind: 'body', hidden: false, note: '' }));

export function initialData() {
  const exercises = [];
  for (const [part, names] of Object.entries(SEED)) {
    for (const n of names) {
      const [name, kind = 'weight'] = n.split(':');
      exercises.push({ id: 'x' + exercises.length, name, part, kind, hidden: false, note: '' });
    }
  }
  exercises.push(...ADDED.map((a) => ({ ...a })));
  return { app: 'kintore', version: 2, exercises, welcomed: false, menus: [], workouts: [], active: null, step: 2.5, lastBackup: null };
}

const str = (v, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '');
const arr = (v) => (Array.isArray(v) ? v : []);

// 保存データや読み込んだファイルを検証し、壊れた項目を除いて整える。
export function normalize(raw) {
  if (!raw || raw.app !== 'kintore' || !Array.isArray(raw.exercises) || !Array.isArray(raw.workouts)) {
    throw new Error('このアプリのバックアップファイルではありません');
  }
  const exercises = raw.exercises
    .filter((e) => e && str(e.id) && str(e.name))
    .map((e) => ({
      id: str(e.id), name: str(e.name),
      part: PARTS.includes(e.part) ? e.part : 'その他',
      kind: Object.hasOwn(KINDS, e.kind) ? e.kind : 'weight',
      hidden: e.hidden === true,
      note: str(e.note, 1000),
    }));
  if (!(raw.version >= 2)) {
    exercises.push(...ADDED.filter((a) => !exercises.some((e) => e.id === a.id || e.name === a.name)).map((a) => ({ ...a })));
  }
  const known = new Set(exercises.map((e) => e.id));
  const set = (s) => ({ w: num(s?.w), r: num(s?.r), ...(s?.done === true ? { done: true } : {}) });
  const entries = (v) => arr(v).filter((e) => known.has(e?.exId)).map((e) => ({ exId: e.exId, sets: arr(e.sets).map(set) }));
  const workout = (w) => ({
    id: str(w.id) || newId(), date: w.date, at: Number(w.at) || 0,
    name: str(w.name), memo: str(w.memo, 1000), entries: entries(w.entries),
  });
  return {
    app: 'kintore', version: 2, exercises, welcomed: raw.welcomed === true,
    menus: arr(raw.menus).filter((m) => m && str(m.id)).map((m) => ({
      id: str(m.id), name: str(m.name),
      items: arr(m.items).filter((i) => known.has(i?.exId))
        .map((i) => ({ exId: i.exId, sets: Math.min(20, Math.max(1, Math.round(Number(i.sets)) || 3)) })),
    })),
    workouts: raw.workouts.filter((w) => w && isYmd(w.date)).map(workout).map((w) => ({
      ...w, entries: w.entries.map((e) => ({ ...e, sets: e.sets.filter((s) => s.r > 0) })).filter((e) => e.sets.length),
    })).filter((w) => w.entries.length).sort(byDate),
    active: raw.active && isYmd(raw.active.date)
      ? { ...workout(raw.active), editId: str(raw.active.editId) || null } : null,
    step: STEPS.includes(raw.step) ? raw.step : 2.5,
    lastBackup: isYmd(raw.lastBackup) ? raw.lastBackup : null,
  };
}
