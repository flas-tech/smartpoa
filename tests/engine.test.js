// Task-selection rule checks. Run before every release: node tests/engine.test.js
'use strict';
const fs = require('fs'); const path = require('path'); const assert = require('assert');
const D = path.join(__dirname, '..', 'docs', 'app');
new Function(fs.readFileSync(path.join(D, 'engine.js'), 'utf8'))();
const E = globalThis.SPE;
const std = JSON.parse(fs.readFileSync(path.join(D, 'data', 'standards.json'), 'utf8')).documents;
let n = 0, bad = 0;
const t = (name, fn) => { n++; try { fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + e.message); } };
const resolve = (p) => { const r = E.resolveStandard(std, p); if (r.error) throw new Error(r.error); return r.doc; };
const req = (p) => E.requiredTasks(resolve(p), p).filter((x) => x.required).map((x) => x.key);

const PROFILES = [
  ['private', 'ASEL', 'acs6c'], ['private', 'AMEL', 'acs6c'], ['private', 'ASES', 'acs6c'], ['private', 'AMES', 'acs6c'], ['private', 'RH', 'acs15'],
  ['commercial', 'ASEL', 'acs7b'], ['commercial', 'AMEL', 'acs7b'], ['commercial', 'RH', 'acs16'], ['instrument', 'ASEL', 'acs8c'], ['atp', 'AMEL', 'acs11a'],
];
PROFILES.forEach(([cert, cls, id]) => t(`${cert} ${cls} resolves to ${id} with required tasks`, () => {
  const p = { cert, cls, purpose: 'practical_test' }; const d = resolve(p);
  assert.strictEqual(d.id, id); assert.ok(req(p).length > 5, 'too few required tasks: ' + req(p).length);
}));
t('single-engine plan never requires a multiengine-only task', () => {
  const p = { cert: 'private', cls: 'ASEL', purpose: 'practical_test' };
  E.requiredTasks(resolve(p), p).filter((x) => x.required).forEach((x) => assert.ok(!x.task.classes || x.task.classes.includes('ASEL'), x.key));
});
t('added AMEL to a commercial ASEL needs fewer tasks than the initial test', () => {
  const a = req({ cert: 'commercial', cls: 'AMEL', purpose: 'added_rating', held: 'ASEL' }); const i = req({ cert: 'commercial', cls: 'AMEL', purpose: 'practical_test' });
  assert.ok(a.length > 0 && a.length < i.length, a.length + ' vs ' + i.length);
});
t('credit: an area is credited only if every planned task in it was graded S', () => {
  const r = E.creditFromAttempt({ plannedKeys: ['I.A', 'I.B', 'II.A', 'III.A'], results: { 'I.A': { grade: 'S' }, 'I.B': { grade: 'S' }, 'II.A': { grade: 'U' } } });
  assert.deepStrictEqual(r.creditAreas.sort(), ['I']); assert.deepStrictEqual(r.retestTasks.sort(), ['II.A', 'III.A']);
});
t('credit: an ungraded task is not treated as passed', () => {
  const r = E.creditFromAttempt({ plannedKeys: ['IV.A', 'IV.B'], results: { 'IV.A': { grade: 'S' } } });
  assert.deepStrictEqual(r.creditAreas, []); assert.deepStrictEqual(r.retestTasks, ['IV.B']);
});
t('credit: a failed area brings back all of its required tasks on the retest', () => {
  const base = { cert: 'private', cls: 'ASEL', purpose: 'practical_test' }; const all = req(base);
  const areas = Array.from(new Set(all.map((k) => k.split('.')[0]))); const keep = areas[0];
  const p = Object.assign({}, base, { purpose: 'retest', creditAreas: areas.filter((a) => a !== keep) });
  assert.deepStrictEqual(req(p).sort(), all.filter((k) => k.split('.')[0] === keep).sort());
});
t('compliance: zero required tasks is a gap', () => {
  const doc = resolve({ cert: 'private', cls: 'ASEL', purpose: 'practical_test' });
  const cc = E.complianceChecks({ doc, profile: { cert: 'private', cls: 'ASEL', purpose: 'practical_test' }, tasks: [], content: { tasks: {} }, priorPoas: [], aktr: [] });
  assert.ok(cc.rows.some((r) => r.id === 'no_tasks' && r.status === 'gap')); assert.strictEqual(cc.ready, false);
});
t('compliance: retest more than 60 days after the attempt is flagged', () => {
  const prof = { cert: 'private', cls: 'ASEL', purpose: 'retest', retestOf: 'x', retestDate: '2026-01-01', creditAreas: [] }; const doc = resolve(prof);
  const cc = E.complianceChecks({ doc, profile: prof, tasks: E.requiredTasks(doc, prof), content: { tasks: {} }, priorPoas: [], aktr: [], testDate: '2026-03-15' });
  assert.ok(cc.rows.some((r) => r.id === 'retest_60'));
});
t('helicopter with wheels requires the wheel-gear task; skids does not', () => {
  const doc = resolve({ cert: 'private', cls: 'RH', purpose: 'practical_test' });
  const w = (g) => E.requiredTasks(doc, { cert: 'private', cls: 'RH', purpose: 'practical_test', gear: g }).filter((x) => x.required && /wheel/i.test(x.reason)).length;
  assert.ok(w('wheels') > 0, 'no wheel task required'); assert.strictEqual(w('skids'), 0);
});
t('local date helper returns YYYY-MM-DD', () => assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(E.localDay())));
console.log(`\n${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
