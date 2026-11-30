// 올리로움 판단 로직 테스트 — 실행: node --test tests/web/
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const L = require('../../web/app/js/logic.js');
const P = require(path.join(__dirname, '../../web/app/data/show_profile.json')).profile;

const adv = (profile, startHour, rain = false) => L.arrivalAdvice({ profile, startHour, rain, rainFactor: 0.907 });

// ── Task 1: 도착 판단 ──
test('주말 18시 → 지하철, 차라면 15시', () => {
  const r = adv(P.weekend, 18);
  assert.deepEqual([r.mode, r.arriveHour, r.leadHours, r.firstVeryBusyHour], ['subway', 15, 3, 16]);
});
test('주말 17시 → 2시간 차라 차 괜찮음', () => {
  const r = adv(P.weekend, 17);
  assert.deepEqual([r.mode, r.arriveHour], ['car', 15]);
});
test('주말 16시 → 차, 15시', () => assert.equal(adv(P.weekend, 16).mode, 'car'));
test('평일 20시 → 차, 19시, 매우 붐비는 시각 없음', () => {
  const r = adv(P.weekday, 20);
  assert.deepEqual([r.mode, r.arriveHour, r.firstVeryBusyHour], ['car', 19, null]);
});
test('비 오면 지수가 줄어 답이 바뀜: 주말 18시 비 → 16시', () => {
  assert.equal(adv(P.weekend, 18, true).arriveHour, 16);
});
test('도착 가능 시각이 없으면 arriveHour null, 지하철', () => {
  const r = adv(Array(24).fill(250), 18);
  assert.deepEqual([r.mode, r.arriveHour, r.leadHours], ['subway', null, null]);
});
test('dayType: 2026-11-28 토 weekend, 11-30 월 weekday, 12-25 성탄절 weekend', () => {
  assert.equal(L.dayType('2026-11-28'), 'weekend');
  assert.equal(L.dayType('2026-11-30'), 'weekday');
  assert.equal(L.dayType('2026-12-25'), 'weekend');
});
test('levelOf 경계: 129 보통, 130 붐빔, 200 매우 붐빔', () => {
  assert.equal(L.levelOf(129), 'normal');
  assert.equal(L.levelOf(130), 'busy');
  assert.equal(L.levelOf(200), 'very');
});

// ── Task 2: 나가기 판단과 실시간 값 ──
const D = { offsets_min: [0, 10, 20, 30, 40, 50, 60], ratio: [1, 0.68, 0.42, 0.41, 0.44, 0.57, 0.54] };
test('18시+120분 → 20:00, 비율 표시, 20분 뒤 0.42', () => {
  const e = L.exitPlan({ startHour: 18, startMinute: 0, showMinutes: 120, decay: D });
  assert.deepEqual([e.endLabel, e.showRatios, e.wait.minutes, e.wait.ratio], ['20:00', true, 20, 0.42]);
});
test('14시 공연 → 16:00, 비율 숨김', () => {
  assert.equal(L.exitPlan({ startHour: 14, startMinute: 0, showMinutes: 120, decay: D }).showRatios, false);
});
test('22시 공연 → 00:00 (다음 날), 출차 기록(20:30~24시) 밖이라 비율 숨김', () => {
  const e = L.exitPlan({ startHour: 22, startMinute: 0, showMinutes: 120, decay: D });
  assert.deepEqual([e.endLabel, e.nextDay, e.showRatios], ['00:00 (다음 날)', true, false]);
});
test('21시 공연 → 23:00 끝, 비율 표시 (20~23시 끝나는 공연만)', () => {
  assert.equal(L.exitPlan({ startHour: 21, startMinute: 0, showMinutes: 120, decay: D }).showRatios, true);
});
test('나가기 모드 창: 19:45 true, 19:44 false, 21:30 true, 21:31 false', () => {
  const a = h => L.exitModeActive({ now: new Date('2026-11-28T' + h + ':00'), showDateISO: '2026-11-28', startHour: 18, startMinute: 0, showMinutes: 120 });
  assert.deepEqual([a('19:45'), a('19:44'), a('21:30'), a('21:31')], [true, false, true, false]);
});
test('자정 넘김: 22시 공연, 다음 날 00:30 true', () => {
  assert.equal(L.exitModeActive({ now: new Date('2026-11-29T00:30:00'), showDateISO: '2026-11-28', startHour: 22, startMinute: 0, showMinutes: 120 }), true);
});
test('parseLive: 정상 값만 숫자, 나머지 null', () => {
  assert.equal(L.parseLive('[{"parking_sum":1961}]'), 1961);
  for (const bad of ['', '9999', '{', '[]', '[{"parking_sum":-3}]']) assert.equal(L.parseLive(bad), null);
});
test('outflow10: 10분 전 2000 → 지금 1860 = 140, 표본 부족이면 null', () => {
  const t0 = Date.parse('2026-11-28T20:00:00');
  assert.equal(L.outflow10([{ t: t0, n: 2000 }, { t: t0 + 10 * 60e3, n: 1860 }]), 140);
  assert.equal(L.outflow10([{ t: t0, n: 2000 }, { t: t0 + 3 * 60e3, n: 1990 }]), null);
});

// ── Task 3: 실시간 비교 기준값 ──
test('baseline: 있는 칸은 값, 8월·없는 달은 null', () => {
  const wk = Array(24).fill(null); wk[18] = 4200;
  const t = { show_day: { '11': { weekend: wk, weekday: Array(24).fill(null) } } };
  assert.equal(L.baseline(t, 11, 'weekend', 18), 4200);
  assert.equal(L.baseline(t, 8, 'weekend', 18), null);
  assert.equal(L.baseline(t, 12, 'weekend', 18), null);
  assert.equal(L.baseline(t, 11, 'weekday', 18), null);
});

// ── Task 4: 캘린더 파일과 공유 문구 ──
const ICS_BASE = { dateISO: '2026-11-28', venueName: 'KSPO DOME', startHour: 18, startMinute: 0, showMinutes: 120, now: new Date('2026-11-23T10:00:00Z') };
test('buildIcs: 차면 도착 15시부터 20시까지, CRLF, 30분 전 알림', () => {
  const s = L.buildIcs({ ...ICS_BASE, arriveHour: 15, mode: 'car' });
  assert.match(s, /^BEGIN:VCALENDAR\r\n/);
  assert.ok(s.includes('DTSTART;TZID=Asia/Seoul:20261128T150000\r\n'));
  assert.ok(s.includes('DTEND;TZID=Asia/Seoul:20261128T200000\r\n'));
  assert.ok(s.includes('TRIGGER:-PT30M'));
  assert.ok(s.includes('SUMMARY:KSPO DOME 공연 (올리로움)'));
  assert.match(s, /END:VCALENDAR\r\n$/);
});
test('buildIcs: 지하철이면 시작 1시간 전부터', () => {
  assert.ok(L.buildIcs({ ...ICS_BASE, arriveHour: 15, mode: 'subway' }).includes('DTSTART;TZID=Asia/Seoul:20261128T170000'));
});
test('buildIcs: 22시 공연은 다음 날 00시에 끝남', () => {
  assert.ok(L.buildIcs({ ...ICS_BASE, startHour: 22, arriveHour: 21, mode: 'car' }).includes('DTEND;TZID=Asia/Seoul:20261129T000000'));
});
test('shareText: 지하철 추천 문구', () => {
  const advice = L.arrivalAdvice({ profile: P.weekend, startHour: 18, rain: false, rainFactor: 0.907 });
  const exit = L.exitPlan({ startHour: 18, startMinute: 0, showMinutes: 120, decay: D });
  assert.equal(L.shareText({ dateISO: '2026-11-28', venueName: 'KSPO DOME', startHour: 18, startMinute: 0, advice, exit, url: 'https://x.example/' }),
    '11월 28일(토) KSPO DOME 18:00 · 지하철 추천 (차라면 15:00 전 도착) — 올리로움 https://x.example/');
});
test('shareText: 차 문구와 출차 안내', () => {
  const advice = L.arrivalAdvice({ profile: P.weekday, startHour: 19, rain: false, rainFactor: 0.907 });
  const exit = L.exitPlan({ startHour: 19, startMinute: 0, showMinutes: 120, decay: D });
  assert.equal(L.shareText({ dateISO: '2026-11-30', venueName: 'KSPO DOME', startHour: 19, startMinute: 0, advice, exit, url: 'https://x.example/' }),
    '11월 30일(월) KSPO DOME 19:00 · 차는 18:00 전 도착, 끝나고 20분 뒤 출차 — 올리로움 https://x.example/');
});

// ── 운영 기간(2028년)까지 공휴일 ──
test('dayType: 2028 설날(1/26)·총선(4/12)·추석 대체공휴일(10/5)은 weekend, 2028-10-06 금은 weekday', () => {
  assert.equal(L.dayType('2028-01-26'), 'weekend');
  assert.equal(L.dayType('2028-04-12'), 'weekend');
  assert.equal(L.dayType('2028-10-05'), 'weekend');
  assert.equal(L.dayType('2028-10-06'), 'weekday');
});

// ── 최종 검토에서 나온 것 ──
test('주말 21시: 권장 도착 20시 뒤엔 매우 붐비는 시각이 없음 (16시 문장이 붙지 않게)', () => {
  const r = adv(P.weekend, 21);
  assert.deepEqual([r.mode, r.arriveHour, r.firstVeryBusyHour], ['car', 20, null]);
});
test('buildIcs: 낮 공연(비율 없음)엔 20분 출차 안내를 넣지 않음', () => {
  const s = L.buildIcs({ ...ICS_BASE, startHour: 14, arriveHour: 13, mode: 'car', showRatios: false });
  assert.ok(!s.includes('20분'));
  assert.ok(L.buildIcs({ ...ICS_BASE, arriveHour: 15, mode: 'car', showRatios: true }).includes('20분'));
});

// ── 주차비 (FAQ: 10분당 600원) ──
test('parkingFee: 15:00 도착 → 20:20 출차 = 320분 = 19,200원, 할인 50%면 9,600원', () => {
  assert.equal(L.parkingFee({ inMinute: 15 * 60, outMinute: 20 * 60 + 20, feePer10: 600 }), 19200);
  assert.equal(L.parkingFee({ inMinute: 15 * 60, outMinute: 20 * 60 + 20, feePer10: 600, discountPct: 50 }), 9600);
});
test('parkingFee: 10분 미만도 10분으로, 자정 넘김도 계산', () => {
  assert.equal(L.parkingFee({ inMinute: 600, outMinute: 601, feePer10: 600 }), 600);
  assert.equal(L.parkingFee({ inMinute: 21 * 60, outMinute: 24 * 60 + 20, feePer10: 600 }), 12000);
});

// ── 오늘 예보 (실시간 보정) ──
const BASE = { show_day: { all: { weekend: Array.from({ length: 24 }, (_, h) => 1000 + h * 100), weekday: Array(24).fill(1500) } } };
test('nowcast: 지금 2,300대, 2025년 같은 시각 공연 날 2,000대(가정) → +15%', () => {
  const t = { show_day: { all: { weekend: Array(24).fill(2000), weekday: Array(24).fill(2000) } } };
  const n = L.nowcast({ live: 2300, nowHour: 14, month: 11, dayKind: 'weekend', base: t, profile: P.weekend, startHour: 18, rainFactor: 0.907, rain: false });
  assert.equal(n.deviationPct, 15);
});
test('nowcast: 오늘이 평소보다 10% 한산하면 주말 18시 공연도 차 가능(16시 도착)으로 바뀜', () => {
  const t = { show_day: { all: { weekend: Array(24).fill(2000), weekday: Array(24).fill(2000) } } };
  const n = L.nowcast({ live: 1800, nowHour: 14, month: 11, dayKind: 'weekend', base: t, profile: P.weekend, startHour: 18, rainFactor: 0.907, rain: false });
  assert.deepEqual([n.advice.mode, n.advice.arriveHour], ['car', 16]);
});
test('nowcast: 시작 1시간 전 예상 대수 = 지금 × (기준 17시 / 기준 14시)', () => {
  const n = L.nowcast({ live: 2600, nowHour: 14, month: 11, dayKind: 'weekend', base: BASE, profile: P.weekend, startHour: 18, rainFactor: 0.907, rain: false });
  assert.deepEqual([n.targetHour, n.predicted], [17, Math.round(2600 * 2700 / 2400)]);
});
test('nowcast: 13시 전, 4시간보다 먼 예보, 시작 이후, 기준 없음이면 null', () => {
  const o = { live: 2000, month: 11, dayKind: 'weekend', base: BASE, profile: P.weekend, rainFactor: 0.907, rain: false };
  assert.equal(L.nowcast({ ...o, nowHour: 12, startHour: 16 }), null);
  assert.equal(L.nowcast({ ...o, nowHour: 13, startHour: 19 }), null);   // 목표 18시까지 5시간
  assert.equal(L.nowcast({ ...o, nowHour: 18, startHour: 18 }), null);
  assert.equal(L.nowcast({ ...o, nowHour: 14, startHour: 18, base: { show_day: {} } }), null);
});

// ── 막대 눌러 "그 시각에 도착하면?" ──
test('whatIf: 주말 18시 공연, 16시 도착 → 2.0배 매우 붐빔, 권장(15시)보다 1시간 늦음, 주차비 15,600원(16:00~20:20)', () => {
  const advice = L.arrivalAdvice({ profile: P.weekend, startHour: 18, rain: false, rainFactor: 0.907 });
  const exit = L.exitPlan({ startHour: 18, startMinute: 0, showMinutes: 120, decay: D });
  const w = L.whatIf({ profile: P.weekend, rain: false, rainFactor: 0.907, hour: 16, startHour: 18, advice, exit, feePer10: 600 });
  assert.deepEqual([w.index, w.level, w.lateHours, w.afterStart, w.fee], [204, 'very', 1, false, 15600]);
});
test('whatIf: 권장보다 이르면 lateHours 음수, 시작 이후 시각은 afterStart', () => {
  const advice = L.arrivalAdvice({ profile: P.weekend, startHour: 18, rain: false, rainFactor: 0.907 });
  const exit = L.exitPlan({ startHour: 18, startMinute: 0, showMinutes: 120, decay: D });
  const o = { profile: P.weekend, rain: false, rainFactor: 0.907, startHour: 18, advice, exit, feePer10: 600 };
  assert.equal(L.whatIf({ ...o, hour: 13 }).lateHours, -2);
  assert.equal(L.whatIf({ ...o, hour: 19 }).afterStart, true);
});

// ── beta(올리로움): 주차칸 사용률 기준 답 ──
const flat = v => Array.from({ length: 24 }, () => v);
test('occupancyPct: 2,520대 ÷ 2,800칸 = 90%, 칸 수가 없으면 null', () => {
  assert.equal(L.occupancyPct(2520, 2800), 90);
  assert.equal(L.occupancyPct(2520, 0), null);
});
test('arrivalPlan: 시작 1시간 전에 여유면 그 시각, 차로', () => {
  const a = L.arrivalPlan({ profile: flat(50), startHour: 18 });
  assert.equal(a.arriveHour, 17); assert.equal(a.level, 'ok'); assert.equal(a.mode, 'car');
});
test('arrivalPlan: 1시간 전에 85% 넘으면 2시간 전, 그때도 85% 넘으면 tight(지하철 쪽)', () => {
  const p = flat(50); p[17] = 90; p[16] = 88;
  const a = L.arrivalPlan({ profile: p, startHour: 18 });
  assert.equal(a.arriveHour, 16); assert.equal(a.level, 'tight'); assert.equal(a.mode, 'subway');
  p[16] = 60;
  assert.equal(L.arrivalPlan({ profile: p, startHour: 18 }).level, 'ok');
});
test('arrivalPlan: 2시간 전에도 100% 넘으면 full', () => {
  const p = flat(50); p[17] = 110; p[16] = 105;
  assert.equal(L.arrivalPlan({ profile: p, startHour: 18 }).level, 'full');
});
test('suggestTransport: 고민이면 여유일 때 차, 거의 만차거나 권한 시각이 지났으면 지하철', () => {
  assert.equal(L.suggestTransport({ advice: { arriveHour: 17, level: 'ok' }, nowHour: null }), 'car');
  assert.equal(L.suggestTransport({ advice: { arriveHour: 16, level: 'tight' }, nowHour: null }), 'subway');
  assert.equal(L.suggestTransport({ advice: { arriveHour: 17, level: 'ok' }, nowHour: 18 }), 'subway');
});
test('audienceProfile: 관람객 수는 기록 범위 안으로 당겨 쓴다', () => {
  const m = { audience_min: 2000, audience_max: 20000, base: flat(10), per_k: flat(1), margin: flat(0) };
  assert.equal(L.audienceProfile(m, 50000)[12], 30);   // 20,000명으로 당김 → 10 + 1 × 20
  assert.equal(L.audienceProfile(m, 500)[12], 12);     // 2,000명으로 당김 → 10 + 1 × 2
});
test('parkAdvice: 가장 붐비는 시각과 그 앞뒤 여유 구간', () => {
  const r = flat(0.3); r[14] = 1.0; r[15] = 0.95; r[13] = 0.8; r[16] = 0.8;
  const a = L.parkAdvice(r);
  assert.equal(a.peakHour, 14); assert.deepEqual(a.busyRanges, [[14, 15]]);
  assert.equal(a.before, 13); assert.equal(a.after, 17);
  assert.equal(L.rangesText(a.busyRanges), '14~16시');
});
test('spotStatus: 평화의광장은 밤 12시까지, 장미는 5~10월', () => {
  const g = { walk: { open: 5, close: 22, late: ['평화의광장'], late_close: 24 }, rose: { bloom_from: 5, bloom_to: 10, open: 5, close: 24 } };
  const s = L.spotStatus(g, 11, 30, 23);
  assert.equal(s.walk.open, true); assert.equal(s.walk.lateOnly, true); assert.equal(s.walk.until, 24);
  assert.equal(s.rose.season, false);
  assert.equal(L.spotStatus(g, 6, 1, 12).rose.season, true);
});
test('lotsSummary: 만차 기록 많은 순서, 몰린 시각대', () => {
  const z = { zones: [{ zone: 'P5', full_days: 30, full_share: 0.4 }, { zone: 'P6', full_days: 35, full_share: 0.43 }], full_by_hour: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 5, 10, 9, 8, 3, 0, 0, 0, 0, 0, 0, 0] };
  const s = L.lotsSummary(z);
  assert.equal(s.zones[0].zone, 'P6'); assert.deepEqual(s.hotRanges, [[13, 15]]);
});
