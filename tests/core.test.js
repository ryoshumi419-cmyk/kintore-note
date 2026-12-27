import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as c from '../docs/js/core.js';
import { GUIDE, TEMPLATES, gearOf } from '../docs/js/guide.js';
import { FIGURES, figure } from '../docs/js/figures.js';

const w = (id, date, exId, sets, at = 0) => ({ id, date, at, name: '', memo: '', entries: [{ exId, sets: sets.map(([w, r]) => ({ w, r })) }] });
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
  assert.deepEqual(n.exercises.slice(26).map((e) => e.id), ['own', 'x26', 'x28']);
  assert.deepEqual([n.workouts, n.menus], [d.workouts, d.menus]);
  assert.equal(c.normalize(n).exercises.length, n.exercises.length);
});

test('今日の目標: 全セット達成なら重く、未達なら同じ重さ', () => {
  assert.match(c.advice([{ w: 40, r: 10 }, { w: 40, r: 12 }], 'weight', 2.5), /42\.5kg/);
  assert.match(c.advice([{ w: 40, r: 10 }, { w: 40, r: 8 }], 'weight', 2.5), /同じ重さ/);
  assert.match(c.advice([{ w: null, r: 15 }], 'time', 2.5), /20秒/);
});

test('次のメニューは、いちばん長く行っていないもの', () => {
  const m = ['A', 'B', 'C'].map((name) => ({ name, items: [{}] })), ws = ['A', 'B', 'C', 'A'].map((name) => ({ name }));
  assert.equal(c.nextMenu(m, ws).name, 'B');
  assert.equal(c.nextMenu(m, ws.slice(0, 1)).name, 'B');
  assert.equal(c.nextMenu([{ name: 'D', items: [] }], ws), null);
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
