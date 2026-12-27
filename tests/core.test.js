import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as c from '../docs/js/core.js';
import { GUIDE, TEMPLATES, GEAR, SETUP, gearOf, isSimilar } from '../docs/js/guide.js';
import { FIGURES, figure } from '../docs/js/figures.js';

const w = (id, date, exId, sets, at = 0) => ({ id, date, at, name: '', memo: '', menuId: '', entries: [{ exId, sets: sets.map(([w, r]) => ({ w, r })) }] });
const weight = () => 'weight';

test('日付: 週の始まり・月またぎ・妥当性', () => {
  assert.equal(c.weekStart('2026-12-25'), '2026-12-21');
  assert.equal(c.weekStart('2026-12-27'), '2026-12-21');
  assert.equal(c.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(c.addMonths('2027-03-31', -1), '2027-02-28');
  assert.ok(c.isYmd('2028-02-29'));
  assert.ok(!c.isYmd('2027-02-29'));
});

test('数値入力: 全角・小数・不正値', () => {
  assert.equal(c.num('62.5'), 62.5);
  assert.equal(c.num('６０'), 60);
  assert.equal(c.num('62,5'), 62.5);
  assert.equal(c.num('0'), 0);
  for (const bad of ['', '-5', 'abc', '1e9', null, undefined, '.']) assert.equal(c.num(bad), null);
});

test('推定1RM', () => {
  assert.equal(c.e1rm(100, 1), 100);
  assert.equal(c.e1rm(60, 10), 80);
  assert.equal(c.e1rm(60, 0), 0);
});

test('前回の記録と自己ベストは対象日以前だけを見て、編集中の記録を除く', () => {
  const ws = [w('a', '2026-12-01', 'x', [[60, 10]]), w('b', '2026-12-10', 'x', [[65, 8]]), w('c', '2026-12-20', 'x', [[70, 5]])];
  assert.equal(c.previousEntry(ws, 'x', '2026-12-25').workout.id, 'c');
  assert.equal(c.previousEntry(ws, 'x', '2026-12-15').workout.id, 'b');
  assert.equal(c.previousEntry(ws, 'x', '2026-12-20', 'c').workout.id, 'b');
  assert.equal(c.previousEntry(ws, 'y', '2026-12-25'), null);
  assert.equal(c.bestScore(ws, 'x', 'weight', '2026-12-05'), 80);
});

test('種目の推移は同じ日をまとめる', () => {
  const ws = [w('a', '2026-12-01', 'x', [[60, 10]]), w('b', '2026-12-01', 'x', [[70, 2]]), w('c', '2026-12-08', 'x', [[65, 8]])];
  const [max, , vol] = c.METRICS.weight;
  assert.deepEqual(c.exerciseSeries(ws, 'x', max), [{ d: '2026-12-01', v: 70 }, { d: '2026-12-08', v: 65 }]);
  assert.deepEqual(c.exerciseSeries(ws, 'x', vol, '2026-12-02'), [{ d: '2026-12-08', v: 520 }]);
});

test('週ごと・月ごとの合計は空の期間も0で並べ、期間外を含めない', () => {
  const ws = [w('z', '2026-11-30', 'x', [[99, 9]]), w('a', '2026-12-02', 'x', [[60, 10]]), w('b', '2026-12-20', 'x', [[50, 10], [50, 10]])];
  assert.deepEqual(c.buckets(ws, weight, '2026-12-01', '2026-12-25', 'week').map((b) => [b.d, b.volume, b.sets]),
    [['2026-11-30', 600, 1], ['2026-12-07', 0, 0], ['2026-12-14', 1000, 2], ['2026-12-21', 0, 0]]);
  assert.deepEqual(c.buckets(ws, weight, '2026-11-01', '2026-12-25', 'month').map((b) => b.sets), [1, 3]);
});

test('目盛りは範囲を覆う', () => {
  for (const [lo, hi] of [[0, 7], [60, 72.5], [0, 12345], [5, 5], [0, 0.3]]) {
    const t = c.niceTicks(lo, hi);
    assert.ok(t[0] <= lo && t.at(-1) >= hi && t.length <= 7, `${lo}-${hi}: ${t}`);
  }
});

test('バックアップ: 往復で変わらず、壊れた項目を除き、別のファイルは拒否', () => {
  const d = c.initialData();
  d.workouts = [w('a', '2026-12-01', 'x0', [[60, 10]])];
  assert.deepEqual(c.normalize(JSON.parse(JSON.stringify(d))), d);
  const bad = structuredClone(d);
  bad.workouts.push(null, w('q', '2026-99-99', 'x0', [[1, 1]]), w('r', '2026-12-02', 'unknown', [[1, 1]]), w('s', '2026-12-02', 'x0', [[1, null]]));
  bad.menus.push(null);
  assert.equal(c.normalize(bad).workouts.length, 1);
  for (const x of [null, [], {}, { app: 'kintore' }]) assert.throws(() => c.normalize(x));
});

test('初期種目すべてに、対応するやり方がある', () => {
  const xs = c.initialData().exercises;
  assert.equal(Object.keys(GUIDE).length, xs.length);
  for (const x of xs) {
    const g = GUIDE[x.id];
    assert.equal(g?.name, x.name);
    assert.ok(g.m && g.s.length >= 3 && g.t.length && g.c.length, x.name);
    assert.ok(gearOf(x.id), x.name);
    assert.ok(FIGURES[x.id]?.q.length === 2 && !figure(x.id).includes('NaN'), x.name);
  }
  for (const t of TEMPLATES) for (const [id] of t.items) assert.ok(GUIDE[id], t.name);
});

test('以前の版のデータには新しい種目だけを加え、記録とメニューは残す', () => {
  const d = c.initialData();
  Object.assign(d, { version: 1, exercises: d.exercises.slice(0, 26), workouts: [w('a', '2026-12-01', 'x0', [[60, 10]])], menus: [{ id: 'm1', name: '胸の日', items: [{ exId: 'x0', sets: 3 }] }] });
  d.exercises.push({ id: 'own', name: 'ヒップリフト', part: '脚', kind: 'body', hidden: false, note: '' });
  const n = c.normalize(d);
  assert.deepEqual(n.exercises.slice(26).map((e) => e.id), ['own', 'x26', 'x28', 'x29']);
  assert.deepEqual([n.workouts, n.menus], [d.workouts, d.menus]);
  assert.equal(c.normalize(n).exercises.length, n.exercises.length);
});

test('版3のデータにはダンベルスクワットだけを加え、一覧から外した種目は戻さない', () => {
  const d = c.initialData();
  d.version = 3;
  d.exercises = d.exercises.filter((e) => e.id !== 'x29' && e.id !== 'x27');
  d.exercises.find((e) => e.id === 'x26').hidden = true;
  const n = c.normalize(d);
  assert.deepEqual(n.exercises.slice(-1).map((e) => [e.name, e.kind]), [['ダンベルスクワット', 'weight']]);
  assert.ok(!n.exercises.some((e) => e.id === 'x27') && n.exercises.find((e) => e.id === 'x26').hidden);
  n.exercises.at(-1).hidden = true;
  assert.equal(c.normalize(n).exercises.filter((e) => e.id === 'x29' && e.hidden).length, 1);
  assert.ok(isSimilar('x11', 'x29') && gearOf('x29') === GEAR.dumbbell);
});

test('今日の目標: 予定のセットを全部10回できたときだけ、重くするよう勧める', () => {
  const sets = (...x) => x.map(([w, r]) => ({ w, r }));
  const up = /42\.5kgに挑戦/;
  assert.match(c.advice(sets([40, 10], [40, 12]), 'weight', 2.5, 2), up);
  assert.match(c.advice(sets([40, 10]), 'weight', 2.5, 1), up);
  assert.match(c.advice(sets([20, 10], [40, 10], [40, 10]), 'weight', 2.5, 3), up);
  assert.match(c.advice(sets([40, 10]), 'weight', 2.5, 2), /前回は1セットでした.*2セットを/);
  assert.match(c.advice(sets([40, 10], [40, 10]), 'weight', 2.5, 3), /3セットを/);
  assert.match(c.advice(sets([20, 10], [40, 10]), 'weight', 2.5, 2), /2セット以上/);
  assert.match(c.advice(sets([40, 10], [40, 8]), 'weight', 2.5, 2), /同じ重さ/);
  // 予定のセット数がない以前の記録では、1セットだけなら勧めない
  assert.doesNotMatch(c.advice(sets([40, 10]), 'weight', 2.5), up);
  assert.match(c.advice(sets([null, 15], [null, 20]), 'time', 2.5, 2), /全セット20秒/);
  assert.match(c.advice(sets([null, 20], [null, 20]), 'time', 2.5, 2), /秒数を増やして/);
});

test('今日の目標: 次の重さとの差が大きい軽い種目は、先に回数を増やす', () => {
  const two = (w, r) => [{ w, r }, { w, r }];
  assert.match(c.advice(two(2, 10), 'weight', 1, 2), /先に全セット15回/);
  assert.match(c.advice(two(2, 15), 'weight', 1, 2), /3kgに挑戦/);
  assert.match(c.advice(two(5, 10), 'weight', 1, 2), /6kgに挑戦/);
  assert.match(c.advice(two(0, 10), 'weight', 1, 2), /15回/);
  assert.match(c.advice(two(20, 10), 'weight', 2.5, 2), /22\.5kgに挑戦/);
  assert.match(c.advice(two(2, 8), 'weight', 1, 2), /全セット10回をめざ/);
});

test('重さの感想で次の重さを変え、きつかった重さからは上げない', () => {
  assert.deepEqual(['light', 'ok', 'hard'].map((f) => c.nextWeight(20, f, 2.5)), [22.5, 20, 17.5]);
  assert.equal(c.nextWeight(1, 'hard', 1), 1);
  const s = (f, r = 10) => [{ w: 40, r, f }, { w: 40, r, f }];
  assert.match(c.advice(s('ok'), 'weight', 2.5, 2), /42\.5kgに挑戦/);
  assert.match(c.advice(s('hard'), 'weight', 2.5, 2), /同じ重さで続け/);
  assert.match(c.advice(s('hard', 7), 'weight', 2.5, 2), /少し軽くして/);
  // 軽くし直した後のセットではなく、いちばん重い重さがきつかったかで判断する
  assert.match(c.advice([{ w: 42.5, r: 10, f: 'hard' }, { w: 40, r: 10, f: 'ok' }], 'weight', 2.5, 2), /きつめ/);
});

test('マシンの種目すべてに、探し方と合わせ方がある', () => {
  for (const x of c.initialData().exercises) if (gearOf(x.id) === GEAR.machine) assert.ok(SETUP[x.id]?.f && SETUP[x.id].a, x.name);
});

test('バックアップの声かけ', () => {
  const ws = (...d) => d.map((date) => ({ date })), t = '2026-12-31', need = (workouts, lastBackup, backupLater) => c.needBackup({ workouts, lastBackup, backupLater }, t);
  assert.equal(need(ws('2026-12-01', '2026-12-02'), null), false);
  assert.equal(need(ws('2026-12-01', '2026-12-02', '2026-12-03'), null), true);
  assert.equal(need(ws('2026-12-01', '2026-12-02', '2026-12-03'), null, '2027-01-01'), false);
  assert.equal(need(ws('2026-12-01', '2026-12-02', '2026-12-03'), null, t), true);
  assert.equal(need(ws('2026-12-20'), '2026-12-02'), false);
  assert.equal(need(ws('2026-12-20'), '2026-12-01'), true);
  assert.equal(need(ws('2026-11-20'), '2026-12-01'), false);
});

test('代わりの種目: おすすめメニューの種目には、似た動きの候補がある', () => {
  const xs = c.initialData().exercises;
  for (const t of TEMPLATES) for (const [id] of t.items) {
    const part = xs.find((x) => x.id === id).part;
    assert.ok(xs.some((x) => x.id !== id && (isSimilar(x.id, id) || x.part === part)), id);
  }
  assert.ok(isSimilar('x4', 'x2') && !isSimilar('x4', 'x7') && !isSimilar('own', 'own'));
});

test('おすすめ: 昨日と同じ部位を避け、名前を変えても記録とのつながりを保つ', () => {
  const part = { ch: '胸', ba: '背中', le: '脚', ar: '腕', ab: '腹' };
  const m = (id, ...xs) => ({ id, name: id + 'の日', items: xs.map((exId) => ({ exId })) });
  const did = (date, menu) => ({ date, menuId: menu.id, name: menu.name, entries: menu.items });
  const [A, B, C] = [m('a', 'ch', 'ar'), m('b', 'ba', 'ar'), m('c', 'le')], all = [A, B, C];
  const rec = (menus, ws, today) => { const r = c.recommend(menus, ws, (id) => part[id], today); return r && [r.menu.id, r.readyOn]; };
  assert.deepEqual(rec(all, [], '2026-12-10'), ['a', null]);
  // 腕は重なっていても、胸の翌日に背中を勧めてよい
  assert.deepEqual(rec(all, [did('2026-12-09', A)], '2026-12-10'), ['b', null]);
  // いちばん長く行っていないのは脚だが、昨日ほかのメニューで脚を使った
  const legs = { date: '2026-12-09', menuId: '', name: '', entries: [{ exId: 'le' }] };
  const ws = [did('2026-12-01', C), did('2026-12-03', A), did('2026-12-05', B), legs];
  assert.deepEqual(rec(all, ws, '2026-12-10'), ['a', null]);
  assert.deepEqual(rec(all, ws, '2026-12-11'), ['c', null]);
  // 全身メニューだけなら、中1日あける
  const F = m('f', 'ch', 'le', 'ab');
  assert.deepEqual(rec([F], [did('2026-12-10', F)], '2026-12-10'), ['f', '2026-12-12']);
  assert.deepEqual(rec([F], [did('2026-12-10', F)], '2026-12-11'), ['f', '2026-12-12']);
  assert.deepEqual(rec([F], [did('2026-12-10', F)], '2026-12-12'), ['f', null]);
  const renamed = { ...A, name: '新しい名前' };
  assert.deepEqual(rec([renamed, B], [did('2026-12-01', B), did('2026-12-05', A)], '2026-12-10'), ['b', null]);
  assert.equal(rec([{ id: 'x', name: '空', items: [] }], [], '2026-12-10'), null);
});

test('以前の版の記録を、名前が同じメニューと結びつける', () => {
  const d = c.initialData();
  d.menus = [{ id: 'm1', name: '胸の日', items: [{ exId: 'x0', sets: 3 }] }];
  d.workouts = [{ ...w('a', '2026-12-01', 'x0', [[60, 10]]), name: '胸の日' }];
  delete d.workouts[0].menuId;
  assert.equal(c.normalize({ ...d, version: 2 }).workouts[0].menuId, 'm1');
  assert.equal(c.normalize({ ...d, version: 3 }).workouts[0].menuId, '');
  const n = c.normalize({ ...d, version: 2, rest: 7, sound: 'x' });
  assert.deepEqual([n.rest, n.sound], [90, true]);
});

test('やり方のメモがない以前の保存データも読める', () => {
  const d = c.initialData();
  for (const e of d.exercises) delete e.note;
  assert.equal(c.normalize(d).exercises[0].note, '');
});

test('オフライン用の一覧に docs/ の全ファイルが含まれる', () => {
  const docs = new URL('../docs/', import.meta.url);
  const sw = readFileSync(new URL('sw.js', docs), 'utf8');
  const files = readdirSync(docs, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => (f.parentPath.replaceAll('\\', '/').split('/docs')[1] + '/' + f.name).replace(/^\/+/, ''));
  for (const f of files) if (f !== 'sw.js' && f !== '.nojekyll') assert.ok(sw.includes(`'${f}'`), f);
});
