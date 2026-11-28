import assert from 'node:assert/strict';
import test from 'node:test';
import { getAllLocations, seedDatabaseIfEmpty } from '../server/db.js';
import { computeCitizenTokenEstimate, evaluateNewReport } from '../server/intelligence.js';
import {
  interpretVoiceInput,
  isFragmentUtterance,
  matchChecklistQuery,
  matchDepartmentOrDisambiguate,
  normalizeDurationMinutes,
  parseCitizenTokenText,
  parseStaffUpdateText,
} from '../server/nlu.js';

seedDatabaseIfEmpty();
const locations = getAllLocations();

test('1. Duration normalization: English hours and half hour', () => {
  assert.equal(normalizeDurationMinutes('5 hours'), 300);
  assert.equal(normalizeDurationMinutes('1.5 hours'), 90);
  assert.equal(normalizeDurationMinutes('half an hour'), 30);
});

test('2. Duration normalization: Tamil & Hindi & Telugu', () => {
  assert.equal(normalizeDurationMinutes('ஐந்து மணி நேரம்'), 300);
  assert.equal(normalizeDurationMinutes('डेढ़ घंटा'), 90);
  assert.equal(normalizeDurationMinutes('అర గంట'), 30);
});

test('3. Department matching: disambiguates "licence registration"', () => {
  const rto = locations.find((l) => l.id === 'coimbatore-rto');
  const res = matchDepartmentOrDisambiguate('licence registration', rto);
  assert.deepEqual(res.ambiguousOptions, ['License Renewal', 'Vehicle Registration']);
});

test('4. Department matching: exact & Tamil synonym mapping', () => {
  const rto = locations.find((l) => l.id === 'coimbatore-rto');
  assert.equal(matchDepartmentOrDisambiguate('licence renewal', rto).department, 'License Renewal');
  assert.equal(matchDepartmentOrDisambiguate('vehicle registration', rto).department, 'Vehicle Registration');
  assert.equal(matchDepartmentOrDisambiguate('உரிமம் புதுப்பித்தல்', rto).department, 'License Renewal');
});

test('5. Fragment rejection: catches dangling phrases without dropping valid ones', () => {
  assert.equal(isFragmentUtterance('I want to apply for my'), true);
  assert.equal(isFragmentUtterance('I am waiting at the'), true);
  assert.equal(isFragmentUtterance("I'm token 78 at Coimbatore RTO, licence renewal"), false);
});

test('6. One-shot voice report fills all 4 fields in one pass', () => {
  const res = interpretVoiceInput({
    text: '85 people waiting at Coimbatore RTO for licence renewal, 5 hours',
    language: 'en',
    step: 'greeting',
    draft: {},
    sessionId: 'test-session-1',
  });
  assert.equal(res.confirmationRequired, true);
  assert.equal(res.draft.locationId, 'coimbatore-rto');
  assert.equal(res.draft.department, 'License Renewal');
  assert.equal(res.draft.queueSize, 85);
  assert.equal(res.draft.waitMinutes, 300);
});

test('7. Out-of-scope question gets polite capability reply', () => {
  const res = interpretVoiceInput({
    text: "What is today's date in the Tamil calendar?",
    language: 'en',
    step: 'greeting',
    draft: {},
    sessionId: 'test-session-1',
  });
  assert.equal(res.detectedIntent, 'out_of_scope');
  assert.match(res.replyText, /token|RTO|queue/i);
});

test('8. Staff update parsing: serving token & lunch break (English + Tamil)', () => {
  const openRes = parseStaffUpdateText('Counter 3 serving token 45 at Coimbatore RTO', locations);
  assert.equal(openRes?.counterName, 'Counter 3');
  assert.equal(openRes?.currentToken, 45);
  assert.equal(openRes?.status, 'open');

  const breakRes = parseStaffUpdateText('Counter 2 closed for lunch at Coimbatore RTO', locations);
  assert.equal(breakRes?.counterName, 'Counter 2');
  assert.equal(breakRes?.status, 'break');

  const tamilRes = parseStaffUpdateText('கவுண்டர் 3 டோக்கன் 48', locations);
  assert.equal(tamilRes?.counterName, 'Counter 3');
  assert.equal(tamilRes?.currentToken, 48);
});

test('9. Citizen token parsing & range calculation', () => {
  const parsed = parseCitizenTokenText("I'm token 78 at Coimbatore RTO, licence renewal", locations);
  assert.equal(parsed?.myToken, 78);
  assert.equal(parsed?.location?.id, 'coimbatore-rto');
  assert.equal(parsed?.department, 'License Renewal');

  const est = computeCitizenTokenEstimate({
    locationId: 'coimbatore-rto',
    department: 'License Renewal',
    myToken: 78,
  });
  assert.ok(est);
  assert.ok(est.tokensAhead > 0);
  assert.ok(est.maxMinutes > est.minMinutes);
  assert.match(est.rangeText, /–.*min/);
});

test('10. Voice document checklist matching (English + Tamil)', () => {
  const enDoc = matchChecklistQuery('What do I need for licence renewal?');
  assert.equal(enDoc?.id, 'licence-renewal');

  const taDoc = matchChecklistQuery('ஓட்டுநர் உரிமம் புதுப்பித்தல் ஆவணங்கள் தேவை');
  assert.equal(taDoc?.id, 'licence-renewal');
  assert.ok(taDoc?.translations.ta.documents.length);
});

test('11. Trust layer flags implausible outliers', () => {
  const outlier = evaluateNewReport({
    locationId: 'coimbatore-gh',
    department: 'Registration counter',
    queueSize: 85,
    waitMinutes: 600,
    sessionId: 'test-device',
  });
  assert.equal(outlier.status, 'flagged_suspicious');
});
