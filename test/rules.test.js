import { test } from 'node:test';
import assert from 'node:assert/strict';
import { namesMatch, runChecks } from '../server/rules.js';
import { runTask } from '../server/ai.js';

test('Marathi names match with an initial for the middle name', () => {
  assert.ok(namesMatch('विठ्ठल दे. शेलार', 'विठ्ठल देवराम शेलार'));
  assert.ok(!namesMatch('विजय तुळशीराम पाटील', 'तुळशीराम काळू पाटील'));
});

const sale = {
  type: 'sale', survey_no: '19', documents: { deed: true, index2: true, satbara: true, id: true }, objections: [],
  record_712: { holders: [{ name: 'गणेश हरी मोरे', area: 0.8 }] },
  txn: { from: ['गणेश हरी मोरे'], to: ['नितीन पवार'], area: 1.2, survey_no: '19' },
};

test('area larger than the holding is flagged', () => {
  const c = runChecks(sale).find((x) => x.code === 'area');
  assert.equal(c.ok, false);
});

test('missing documents are flagged', () => {
  const c = runChecks({ ...sale, documents: { deed: true } }).find((x) => x.code === 'documents');
  assert.equal(c.ok, false);
});

test('rule-based fallback suggests return when a serious check fails, never a final decision', async () => {
  delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
  const r = await runTask('scrutiny', { ...sale, village: 'कसारा', applicant: 'x', entry_no: 'FF-1' }, runChecks(sale));
  assert.equal(r.suggestion, 'return_applicant');
  assert.equal(r.source, 'rules');
});
