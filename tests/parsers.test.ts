// Isolate tests from data/queueless.db so test runs never affect the live app database
process.env.QUEUELESS_DB_PATH = ':memory:';

import assert from 'node:assert/strict';
import test from 'node:test';

const { addCrowdReport, clearAllCrowdData, getAllLocations, seedDatabaseIfEmpty } =
  await import('../server/db.js');
const { buildLocationSummary } = await import('../server/intelligence.js');
const { extractCrowdLevel, extractWaitMinutes, interpretEnglishVoice, matchLocation } =
  await import('../server/nlu.js');
const { encodeWav16k, splitIntoSpeechChunks } = await import('../src/audio.js');

seedDatabaseIfEmpty();
clearAllCrowdData();
const locations = getAllLocations();

test('1. Seeds exactly 10 Coimbatore locations with zero initial reports or history', () => {
  assert.equal(locations.length, 10);
  const categories = new Set(locations.map((l) => l.category));
  assert.deepEqual(categories, new Set(['hospital', 'public_office', 'restaurant']));

  const rto = locations.find((l) => l.id === 'coimbatore-rto')!;
  const summary = buildLocationSummary(rto);
  assert.equal(summary.reportsLastHour, 0);
  assert.equal(summary.lastReportedTime, null);
  assert.equal(summary.presentStatusText, 'No data has been collected in the past one hour.');
  assert.equal(summary.historicalHourText, 'No historical data found for this hour.');
  assert.equal(summary.generalTrendsText, 'No required data found.');
});

test('2. Wait minutes and crowd level extraction in English', () => {
  assert.equal(extractWaitMinutes('40 minutes wait'), 40);
  assert.equal(extractWaitMinutes('half an hour'), 30);
  assert.equal(extractWaitMinutes('1.5 hours'), 90);
  assert.equal(extractCrowdLevel('very crowded right now'), 'heavy');
  assert.equal(extractCrowdLevel('not crowded at all'), 'less');
  assert.equal(extractCrowdLevel('moderate crowd'), 'moderate');
});

test('3. Matches Coimbatore location names and aliases', () => {
  assert.equal(matchLocation('How is the crowd at Coimbatore RTO?', locations)?.id, 'coimbatore-rto');
  assert.equal(matchLocation('Annapoorna is very crowded', locations)?.id, 'annapoorna-rspuram');
  assert.equal(matchLocation('less crowd at Ganga Hospital', locations)?.id, 'ganga-hospital');
});

test('4. Rejects unlisted / close-sounding places like Tirupur Govt Hospital', () => {
  const res = interpretEnglishVoice({ text: 'How crowded is Tirupur Govt Hospital?' });
  assert.equal(res.intent, 'out_of_scope');
  assert.equal(res.matchedLocationId, undefined);
  assert.match(res.replyText, /not available/i);
});

test('5. Asking for a blank place returns its 4-part empty summary', () => {
  clearAllCrowdData();
  const res = interpretEnglishVoice({ text: 'How is the crowd at Coimbatore RTO?' });
  assert.equal(res.intent, 'ask');
  assert.equal(res.matchedLocationId, 'coimbatore-rto');
  assert.equal(res.summary?.reportsLastHour, 0);
  assert.match(res.speakText, /No data has been collected in the past one hour/);
  assert.match(res.speakText, /No historical data found for this hour/);
  assert.match(res.speakText, /No required data found/);
});

test('6. Reporting crowd status returns concise confirmation without reading trends aloud and flags outlier', () => {
  clearAllCrowdData();
  const res1 = interpretEnglishVoice({
    text: 'Coimbatore GH is very crowded, 35 minutes wait',
  });
  assert.equal(res1.intent, 'report');
  assert.doesNotMatch(res1.speakText, /General crowd trends/i);

  const res2 = interpretEnglishVoice({
    text: 'Coimbatore GH is very crowded, 220 minutes wait',
  });
  assert.equal(res2.intent, 'report');
  assert.equal(res2.summary?.reportsLastHour, 2);
  assert.ok(res2.summary?.outlierNote);
  assert.match(res2.summary!.outlierNote!, /Possible outlier/i);
});

test('7. Out-of-scope queries like documents or appointments are politely declined without location-unavailable wording', () => {
  const res1 = interpretEnglishVoice({ text: 'What documents are required for licence renewal?' });
  assert.equal(res1.intent, 'out_of_scope');
  assert.doesNotMatch(res1.replyText, /not available/i);

  const res2 = interpretEnglishVoice({ text: 'Book an appointment at PSG Hospital' });
  assert.equal(res2.intent, 'out_of_scope');
  assert.doesNotMatch(res2.replyText, /not available/i);
});

test('8. Manual crowd report populates past-hour count and historical data from blank state', () => {
  clearAllCrowdData();
  const report = addCrowdReport({
    locationId: 'haribhavanam-peelamedu',
    crowdLevel: 'moderate',
    waitMinutes: 22,
    note: 'Evening crowd picking up',
    source: 'manual',
  });
  assert.equal(report.locationId, 'haribhavanam-peelamedu');
  const hari = getAllLocations().find((l) => l.id === 'haribhavanam-peelamedu')!;
  const summary = buildLocationSummary(hari);
  assert.equal(summary.reportsLastHour, 1);
  assert.ok(summary.lastReportedTime !== null);
  assert.match(summary.presentStatusText, /22 min/);
  assert.match(summary.historicalHourText, /moderate crowd/i);
  assert.match(summary.generalTrendsText, /Data for other hours is not available/i);
});

test('9. Vague location asks for clarification and preserves pending crowd details across turns', () => {
  clearAllCrowdData();
  const turn1 = interpretEnglishVoice({ text: 'hospital is very crowded, 35 minutes wait' });
  assert.equal(turn1.intent, 'clarify');
  assert.ok((turn1.candidateLocations?.length ?? 0) >= 2);
  assert.equal(turn1.pending?.waitMinutes, 35);
  assert.equal(turn1.pending?.crowdLevel, 'heavy');

  const turn2 = interpretEnglishVoice({
    text: 'Ganga Hospital',
    pending: turn1.pending,
  });
  assert.equal(turn2.intent, 'report');
  assert.equal(turn2.matchedLocationId, 'ganga-hospital');
  assert.equal(turn2.submittedReport?.waitMinutes, 35);
});

test('10. Crowd level without waiting time asks for waiting time instead of guessing 10/20/40', () => {
  clearAllCrowdData();
  const turn1 = interpretEnglishVoice({ text: 'Coimbatore RTO is heavily crowded' });
  assert.equal(turn1.intent, 'clarify');
  assert.equal(turn1.matchedLocationId, 'coimbatore-rto');
  assert.equal(turn1.submittedReport, undefined);
  assert.equal(turn1.pending?.crowdLevel, 'heavy');
  assert.match(turn1.replyText, /waiting time/i);

  const turn2 = interpretEnglishVoice({ text: '25 minutes', pending: turn1.pending });
  assert.equal(turn2.intent, 'report');
  assert.equal(turn2.submittedReport?.crowdLevel, 'heavy');
  assert.equal(turn2.submittedReport?.waitMinutes, 25);
});

test('11. Present crowd status uses median waiting time to avoid skewing by outliers', () => {
  clearAllCrowdData();
  addCrowdReport({
    locationId: 'coimbatore-gh',
    crowdLevel: 'less',
    waitMinutes: 15,
    source: 'manual',
  });
  addCrowdReport({
    locationId: 'coimbatore-gh',
    crowdLevel: 'moderate',
    waitMinutes: 20,
    source: 'manual',
  });
  addCrowdReport({
    locationId: 'coimbatore-gh',
    crowdLevel: 'heavy',
    waitMinutes: 180,
    source: 'manual',
  });

  const gh = getAllLocations().find((l) => l.id === 'coimbatore-gh')!;
  const summary = buildLocationSummary(gh);
  assert.match(summary.presentStatusText, /likely waiting time of around 20 min/i);
  assert.doesNotMatch(summary.presentStatusText, /180 min/);
  assert.ok(summary.outlierNote);
});

test('12. WAV encoder produces valid 16kHz mono PCM RIFF header', () => {
  const input48k = new Float32Array(48000); // 1 second at 48kHz
  for (let i = 0; i < input48k.length; i++) {
    input48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.2;
  }
  const wav = encodeWav16k([input48k], 48000);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const riff = String.fromCharCode(wav[0], wav[1], wav[2], wav[3]);
  const wave = String.fromCharCode(wav[8], wav[9], wav[10], wav[11]);
  assert.equal(riff, 'RIFF');
  assert.equal(wave, 'WAVE');
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(wav.byteLength, 44 + 16000 * 2);
});

test('13. Speech chunker splits long summaries cleanly into <=4 chunks without breaking Dr. or decimals', () => {
  const longSummary =
    'Coimbatore Central RTO. 2 reports in the past one hour. Last reported at 11:05 AM. Present crowd status at this hour: Users mention the place is moderately crowded at this hour, with a likely waiting time of around 25 min. Historical crowd data for this hour: Moderate crowd is expected at 1.5 hours wait on Dr. Nanjappa Road. General crowd trends: Peak is around 6 PM.';
  const chunks = splitIntoSpeechChunks(longSummary);
  assert.ok(chunks.length >= 2 && chunks.length <= 4);
  assert.equal(chunks.join(' '), longSummary);
  assert.ok(chunks.some((c) => c.includes('1.5 hours') && c.includes('Dr. Nanjappa')));
});
