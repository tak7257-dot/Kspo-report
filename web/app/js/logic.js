/* 덜붐빌때 판단 로직 — 화면(DOM)과 상관없는 계산만 모아 둔 파일.
   브라우저에서는 window.Logic, Node 테스트에서는 require()로 쓴다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(this, function () {
  'use strict';

  // 공휴일(대체공휴일 포함). 행정안전부 공휴일 기준, 바뀌면 이 목록만 고치세요.
  var HOLIDAYS = [
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-01', '2026-03-02', '2026-05-05', '2026-05-24',
    '2026-05-25', '2026-06-03', '2026-06-06', '2026-08-15', '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26',
    '2026-10-03', '2026-10-05', '2026-10-09', '2026-12-25',
    '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-05', '2027-05-13',
    '2027-06-06', '2027-08-15', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-03', '2027-10-04',
    '2027-10-09', '2027-10-11', '2027-12-25', '2027-12-27',
    // 2028: 설날 1/25~27, 국회의원 선거 4/12, 부처님오신날 5/2, 추석 10/2~4(개천절과 겹쳐 10/5 대체)
    '2028-01-01', '2028-01-25', '2028-01-26', '2028-01-27', '2028-03-01', '2028-04-12', '2028-05-02', '2028-05-05',
    '2028-06-06', '2028-08-15', '2028-10-02', '2028-10-03', '2028-10-04', '2028-10-05', '2028-10-09', '2028-12-25'
  ];   // 운영 약속(2028년)까지. 2029년부터는 이 목록에 한 해씩 더하면 된다.

  var BUSY = 130, VERY_BUSY = 200;   // 평소의 1.3배 붐빔, 2배 매우 붐빔 (show_profile.json levels와 같은 값)
  var MAX_LEAD_HOURS = 2;            // 권장 도착이 시작보다 2시간 넘게 이르면 지하철을 권한다 (사용자 결정). 화면에서는 차로 갈지 고민이라고 한 사람에게만 쓴다
  var EARLIEST_HOUR = 10;            // 10시보다 이른 도착은 권하지 않는다

  // 토·일·공휴일이면 'weekend', 아니면 'weekday'
  function dayType(dateISO) {
    var d = new Date(dateISO + 'T00:00:00');
    var w = d.getDay();
    return (w === 0 || w === 6 || HOLIDAYS.indexOf(dateISO) >= 0) ? 'weekend' : 'weekday';
  }

  // 주차칸 사용률(%) 기준: 안내된 주차 규모(칸 수)에 견줘 70% 넘게 차면 붐빔, 85% 넘게 차면 거의 만차로 본다.
  // 85%는 빈칸을 찾아 도는 시간이 길어지기 시작하는 수준으로 잡은 값이다 (주차 관리에서 흔히 쓰는 기준).
  var OCC = { busy: 70, very: 85 };
  function occupancyPct(count, capacity) {
    return (typeof count === 'number' && capacity > 0) ? Math.round(count / capacity * 100) : null;
  }

  // 값 → 3단계. lv 를 주면 그 기준({busy, very})으로, 안 주면 혼잡 지수(평소 = 100) 기준으로 나눈다
  function levelOf(index, lv) {
    var busy = lv ? lv.busy : BUSY, very = lv ? lv.very : VERY_BUSY;
    return index >= very ? 'very' : index >= busy ? 'busy' : 'normal';
  }

  // 차를 가져가도 될까? 시작 1시간 전부터 거꾸로 보며, '매우 붐빔' 아래인 가장 늦은 시각을 권장 도착으로.
  // o.very: 매우 붐빔의 기준값. 주차칸 사용률을 넣을 때는 85(거의 만차), 안 주면 혼잡 지수 기준(평소의 2배)
  function arrivalAdvice(o) {
    var f = o.rain ? o.rainFactor : 1, very = o.very || VERY_BUSY;
    var idx = o.profile.map(function (v) { return v * f; });
    var arrive = null;
    for (var h = o.startHour - 1; h >= EARLIEST_HOUR; h--) {
      if (idx[h] < very) { arrive = h; break; }
    }
    // 권장 도착 뒤(도착 시각이 없으면 10시부터) 시작 전까지, 처음으로 매우 붐비는 시각
    var firstVery = null;
    for (var k = (arrive === null ? EARLIEST_HOUR : arrive + 1); k < o.startHour; k++) {
      if (idx[k] >= very) { firstVery = k; break; }
    }
    // 권장 도착보다 이른 시각 가운데 매우 붐비는 시각: 낮에 가장 차는 날에는 너무 일찍 와도 자리가 없다
    var fullBefore = [];
    if (arrive !== null) for (var b = EARLIEST_HOUR; b < arrive; b++) if (idx[b] >= very) fullBefore.push(b);
    var lead = arrive === null ? null : o.startHour - arrive;
    return {
      mode: (arrive === null || lead > MAX_LEAD_HOURS) ? 'subway' : 'car',
      arriveHour: arrive,
      leadHours: lead,
      firstVeryBusyHour: firstVery,
      fullBefore: fullBefore,
      indexAtArrive: arrive === null ? null : idx[arrive]
    };
  }

  // 공연 크기(관람객 수)에 맞춘 시각별 주차칸 사용률(%): base + per_k × (관람객 ÷ 1000) + margin.
  // model: occupancy.json 의 by_audience[평일|주말] (2025년 공연 날로 맞춘 식. margin 은 그 크기의 공연 날 가운데 붐비는 날까지의 여유)
  // 식이 없는 시각은 0, 관람객 수는 기록에 있던 범위 안으로 당겨 쓴다 (범위 밖으로 늘려 짐작하지 않는다)
  function audienceProfile(model, audience) {
    var a = Math.min(Math.max(audience, model.audience_min), model.audience_max) / 1000;
    return model.base.map(function (b, h) {
      return b === null || b === undefined ? 0 : Math.max(0, b + model.per_k[h] * a + model.margin[h]);
    });
  }

  // 차로 올 때 언제까지 오면 되나 (주차칸 사용률 기준).
  // 기준은 "공연에 늦지 않게"다. 기관 안내(공연 시간이 임박하면 1시간가량 여유)에 따라 시작 1시간 전 도착을 기본으로 하고,
  // 그 시각에 주차장이 거의 차 있으면(very 이상) 자리 찾는 시간을 보태 한 시간 더 일찍(2시간 전) 오라고 한다.
  // level: 그렇게 권한 시각의 주차장 — 'ok' 여유 / 'tight' 거의 만차(자리 찾는 데 시간이 걸림) / 'full' 칸 수를 넘김(만차일 수 있음)
  // easyHour: 거의 만차가 되기 전인 가장 늦은 시각 (일찍 와서 편하게 대고 싶은 사람을 위한 선택지. 답이 아니다)
  function arrivalPlan(o) {
    var f = o.rain ? o.rainFactor : 1, very = o.very || OCC.very, full = o.full || 100;
    var idx = o.profile.map(function (v) { return v * f; });
    var arrive = o.startHour - 1, level = 'ok';
    if (idx[arrive] >= very) {
      arrive = Math.max(EARLIEST_HOUR, o.startHour - 2);
      level = idx[arrive] >= full ? 'full' : idx[arrive] >= very ? 'tight' : 'ok';
    }
    var firstVery = null, fullBefore = [], easy = null, h;
    for (h = arrive + 1; h < o.startHour; h++) if (idx[h] >= very) { firstVery = h; break; }
    for (h = EARLIEST_HOUR; h < arrive; h++) if (idx[h] >= very) fullBefore.push(h);
    if (level !== 'ok') for (h = arrive - 1; h >= EARLIEST_HOUR; h--) if (idx[h] < very) { easy = h; break; }
    return {
      mode: level === 'ok' ? 'car' : 'subway',
      arriveHour: arrive,
      leadHours: o.startHour - arrive,
      level: level,
      easyHour: easy,
      firstVeryBusyHour: firstVery,
      fullBefore: fullBefore,
      indexAtArrive: idx[arrive]
    };
  }

  // 차로 갈지 고민인 사람에게 권할 교통편: 'car' | 'subway'.
  // 권한 시각에도 주차장이 거의 차 있거나(level 이 ok 가 아님), 오늘인데 그 시각이 이미 지났으면 지하철.
  // (예전 규칙으로 낸 답에는 level 이 없다: 권할 시각이 없거나 시작보다 2시간 넘게 일찍 와야 하면 지하철)
  // o.advice: arrivalPlan 또는 arrivalAdvice 의 결과, o.nowHour: 오늘 공연이면 지금 시(時), 아니면 null
  function suggestTransport(o) {
    var a = o.advice, now = typeof o.nowHour === 'number' ? o.nowHour : null;
    if (a.arriveHour === null) return 'subway';
    if (now !== null && now > a.arriveHour) return 'subway';
    if (a.level) return a.level === 'ok' ? 'car' : 'subway';
    return a.leadHours > MAX_LEAD_HOURS ? 'subway' : 'car';
  }

  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var WAIT_MINUTES = 20;    // 끝나고 기다렸다 나가기를 권하는 시간
  var EVENING_MIN = 20 * 60, EVENING_MAX = 23 * 60; // 출차 몰림 모양은 20:30~24시 저녁 기록 → 20~23시에 끝나는 공연에만 비율을 보여 준다 (끝 + 20분 뒤까지 기록 안에 들도록)

  // 공연이 언제 끝나고, 20분 기다리면 출차가 얼마로 줄어드는지
  function exitPlan(o) {
    var end = o.startHour * 60 + o.startMinute + o.showMinutes;
    var nextDay = end >= 24 * 60;
    var m = end % (24 * 60);
    var i = o.decay.offsets_min.indexOf(WAIT_MINUTES);
    return {
      endHour: Math.floor(m / 60), endMinute: m % 60, nextDay: nextDay,
      endLabel: pad2(Math.floor(m / 60)) + ':' + pad2(m % 60) + (nextDay ? ' (다음 날)' : ''),
      showRatios: end >= EVENING_MIN && end <= EVENING_MAX,
      wait: { minutes: WAIT_MINUTES, ratio: o.decay.ratio[i] }
    };
  }

  // 나가기 모드를 띄울 때인가: 예상 종료 15분 전부터 종료 90분 뒤까지
  function exitModeActive(o) {
    var day0 = new Date(o.showDateISO + 'T00:00:00').getTime();
    var end = day0 + (o.startHour * 60 + o.startMinute + o.showMinutes) * 60e3;
    var t = o.now.getTime();
    return t >= end - 15 * 60e3 && t <= end + 90 * 60e3;
  }

  // 실시간 주차 API 응답 '[{"parking_sum":1961}]' → 1961. 점검(9999)·빈 응답·이상한 값은 null
  function parseLive(text) {
    try {
      var j = JSON.parse(text);
      var n = Array.isArray(j) && j[0] ? j[0].parking_sum : null;
      return (typeof n === 'number' && isFinite(n) && n >= 0) ? n : null;
    } catch (e) { return null; }
  }

  // 최근 10분 동안 줄어든 대수: 가장 최근 표본과 8~12분 앞선 표본의 차이. 맞는 표본이 없으면 null
  function outflow10(samples) {
    if (!samples || samples.length < 2) return null;
    var last = samples[samples.length - 1], best = null;
    for (var i = 0; i < samples.length - 1; i++) {
      var gap = last.t - samples[i].t;
      if (gap >= 8 * 60e3 && gap <= 12 * 60e3 && (best === null || Math.abs(gap - 6e5) < Math.abs(last.t - best.t - 6e5))) best = samples[i];
    }
    return best === null ? null : Math.max(0, best.n - last.n);
  }

  // 실시간 비교 기준값(2025년 공연 날 같은 달·요일유형·시각 중앙값). 없으면 null
  function baseline(table, month, dayKind, hour) {
    var m = table && table.show_day && table.show_day[String(month)];
    var v = m && m[dayKind] ? m[dayKind][hour] : null;
    return typeof v === 'number' ? v : null;
  }

  // 날짜 문자열 + 분 → 'YYYYMMDDTHHMM00' (자정을 넘으면 다음 날)
  function icsStamp(dateISO, minutes) {
    var d = new Date(dateISO + 'T00:00:00');
    d.setMinutes(minutes);
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + pad2(d.getMinutes()) + '00';
  }

  // 캘린더 파일(.ics) 내용. 차면 권장 도착부터, 지하철이면 시작 1시간 전부터 공연 끝까지, 30분 전 알림
  // noCar: 차 없이 가는 사람 (주차 안내를 넣지 않는다)
  // drive: 차로 온다고 한 사람 (지하철을 권하지 않고, 권장 도착이 아무리 일러도 그 시각부터 적는다)
  function buildIcs(o) {
    var start = o.startHour * 60 + o.startMinute;
    var drive = !o.noCar && (o.mode === 'car' || o.drive === true) && o.arriveHour !== null;
    var from = (drive && o.arriveHour !== null) ? o.arriveHour * 60 : start - 60;
    var now = (o.now || new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    var note = o.noCar ? '지하철로 가요. 시작 1시간 전 도착 기준이에요.'
      : drive
      ? '차는 ' + pad2(o.arriveHour) + ':00 전 도착.' + (o.showRatios ? ' 끝나고 20분 쉬었다 나가면 덜 막혀요.' : '')
      : o.drive ? '주차장이 일찍부터 꽉 차는 날이에요. 여유 있게 오세요.'
      : '이날은 지하철을 권해요.';
    var lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//deolbumbilttae//KO', 'CALSCALE:GREGORIAN',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE',
      'BEGIN:VEVENT',
      'UID:' + o.dateISO + '-' + start + '@deolbumbilttae',
      'DTSTAMP:' + now,
      'DTSTART;TZID=Asia/Seoul:' + icsStamp(o.dateISO, from),
      'DTEND;TZID=Asia/Seoul:' + icsStamp(o.dateISO, start + o.showMinutes),
      'SUMMARY:' + o.venueName + ' 공연 (올리로움)',
      'LOCATION:올림픽공원 ' + o.venueName,
      'DESCRIPTION:' + note,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + o.venueName + ' 공연', 'TRIGGER:-PT30M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ];
    return lines.join('\r\n') + '\r\n';
  }

  // 같이 갈 사람에게 보낼 한 줄 문구
  function shareText(o) {
    var d = new Date(o.dateISO + 'T00:00:00');
    var head = (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + '일월화수목금토'[d.getDay()] + ') ' + o.venueName + ' ' +
      pad2(o.startHour) + ':' + pad2(o.startMinute) + ' · ';
    var a = o.advice, body;
    if (o.noCar) {   // 차 없이 가는 사람: 주차 이야기 없이 끝나는 시각만
      body = '지하철로 가요, ' + o.exit.endLabel + '쯤 끝나요';
    } else if (a.mode === 'car' || (o.drive && a.arriveHour !== null)) {
      body = '차는 ' + pad2(a.arriveHour) + ':00 전 도착' + (o.exit.showRatios ? ', 끝나고 ' + o.exit.wait.minutes + '분 뒤 출차' : '');
    } else if (o.drive) {   // 차로 온다고 한 사람: 권할 도착 시각이 없어도 지하철을 권하지 않는다
      body = '주차장이 일찍부터 꽉 차는 날';
    } else {
      body = '지하철 추천' + (a.arriveHour !== null ? ' (차라면 ' + pad2(a.arriveHour) + ':00 전 도착)' : '');
    }
    return head + body + ' — 올리로움 ' + o.url;
  }

  // 주차비: 「자주 묻는 질문정보」의 후불 요금(10분당 feePer10원). 10분 미만은 10분으로 올림
  function parkingFee(o) {
    var units = Math.ceil(Math.max(0, o.outMinute - o.inMinute) / 10);
    return Math.round(units * o.feePer10 * (1 - (o.discountPct || 0) / 100));
  }

  // 오늘 예보 (실시간 보정): 지금 주차 대수가 2025년 공연 날 같은 시각보다 몇 % 많은지(편차)를 보고,
  // 그 편차가 앞으로 4시간 이어진다고 보고 혼잡 지수와 권장 도착을 다시 계산한다.
  // 2025년 공연 날로 되짚어 보니 13시 이후, 4시간 안쪽 예보에서 오차가 줄었다 (src/nowcast_check.py).
  var NOW_MIN_HOUR = 13, NOW_MAX_LEAD = 4;
  function nowcast(o) {
    var target = o.startHour - 1;
    if (o.nowHour < NOW_MIN_HOUR || o.nowHour >= o.startHour || target - o.nowHour > NOW_MAX_LEAD) return null;
    var bNow = baseline(o.base, o.month, o.dayKind, o.nowHour), bT = baseline(o.base, o.month, o.dayKind, target);
    if (bNow === null || bT === null) { bNow = baseline(o.base, 'all', o.dayKind, o.nowHour); bT = baseline(o.base, 'all', o.dayKind, target); }
    if (!bNow || bT === null) return null;
    var dev = o.live / bNow;
    var prof = o.profile.map(function (v, h) { return (h >= o.nowHour && h <= o.nowHour + NOW_MAX_LEAD) ? v * dev : v; });
    return {
      deviationPct: Math.round((dev - 1) * 100),
      deviation: dev,          // 오늘 ÷ 2025년 같은 시각 (1보다 크면 더 붐빔)
      fromHour: o.nowHour, toHour: o.nowHour + NOW_MAX_LEAD,   // 이 시각 범위에만 오늘 흐름을 곱했다
      profile: prof,
      targetHour: target,
      predicted: Math.round(o.live * bT / bNow),
      advice: (o.plan ? arrivalPlan : arrivalAdvice)({ profile: prof, startHour: o.startHour, rain: o.rain, rainFactor: o.rainFactor, very: o.very })   // o.plan: 새 규칙(늦지 않게)으로
    };
  }

  // 막대를 눌러 고른 시각에 도착한다면: 그때 값(혼잡 지수 또는 사용률)·단계, 권장 도착과의 차이(시간), 출차까지 주차비
  // o.levels: 단계 기준({busy, very}). o.mean: 평균 사용률을 함께 주면 그 시각 평균도 돌려준다
  function whatIf(o) {
    var f = o.rain ? o.rainFactor : 1;
    var v = o.profile[o.hour] * f;
    var e = o.exit;
    var out = e.endHour * 60 + e.endMinute + (e.nextDay ? 1440 : 0) + (e.showRatios ? e.wait.minutes : 0);
    return {
      index: Math.round(v),
      mean: o.mean ? Math.round(o.mean[o.hour] * f) : null,
      level: levelOf(v, o.levels),
      lateHours: o.advice.arriveHour === null ? null : o.hour - o.advice.arriveHour,
      afterStart: o.hour >= o.startHour,
      fee: o.feePer10 ? parkingFee({ inMinute: o.hour * 60, outMinute: out, feePer10: o.feePer10 }) : null
    };
  }

  // ── 공원 나들이: 공연 없이 오는 날 ──
  // park_mode.json 의 요일 순서는 월(0)~일(6). 평일에 든 공휴일은 일요일 기록으로 본다 (공휴일만 따로 모은 기록은 없다).
  // 토요일과 겹친 공휴일은 토요일 기록이 따로 있으므로 그대로 토요일로 본다.
  function parkDayIndex(dateISO) {
    var i = (new Date(dateISO + 'T00:00:00').getDay() + 6) % 7;
    return (i < 5 && HOLIDAYS.indexOf(dateISO) >= 0) ? 6 : i;
  }

  // 이어진 시각끼리 묶는다: [9, 10, 13, 14] → [[9, 10], [13, 14]]
  function hourRanges(hours) {
    var out = [];
    hours.forEach(function (h) {
      var last = out[out.length - 1];
      if (last && h === last[1] + 1) last[1] = h; else out.push([h, h]);
    });
    return out;
  }
  // 묶은 시각을 글로: [[14, 16]] → '14~17시' (16시대가 끝나는 17시까지)
  function rangesText(ranges) {
    return ranges.map(function (r) { return r[0] + '~' + (r[1] + 1) + '시'; }).join(', ');
  }

  var VISIT_FROM = 9, VISIT_TO = 20;          // 나들이 도착 시각으로 따져 보는 범위
  var PEAK_SHARE = 0.9, CALM_SHARE = 0.75;    // 그날 가장 붐빌 때를 1로 놓고 0.9 이상 = 가장 붐빔, 0.75 이하 = 여유
  function parkLevel(share) { return share >= PEAK_SHARE ? 'very' : share > CALM_SHARE ? 'busy' : 'normal'; }

  // 그 요일의 시간대별 값(24칸)에서 가장 붐비는 시간대와, 그 앞뒤로 여유로운 도착 시각을 찾는다.
  //   before: 이 시각 '전에' 오면 여유 (9시부터 끊기지 않고 여유로운 구간의 끝). 없으면 null
  //   after : 이 시각 '부터' 여유 (20시까지 끊기지 않고 여유로운 구간의 시작). 없으면 null
  function parkAdvice(ratio) {
    var peak = 0, peakHour = null, h;
    for (h = VISIT_FROM; h <= VISIT_TO; h++) if (ratio[h] > peak) { peak = ratio[h]; peakHour = h; }
    if (!(peak > 0)) return null;
    var share = ratio.map(function (v) { return Math.min(1, v / peak); });
    var busy = [];
    for (h = VISIT_FROM; h <= VISIT_TO; h++) if (share[h] >= PEAK_SHARE) busy.push(h);
    var before = null, after = null;
    for (h = VISIT_FROM; h < busy[0]; h++) { if (share[h] <= CALM_SHARE) before = h + 1; else break; }
    for (h = VISIT_TO; h > busy[busy.length - 1]; h--) { if (share[h] <= CALM_SHARE) after = h; else break; }
    return { peakHour: peakHour, busyHours: busy, busyRanges: hourRanges(busy), before: before, after: after, share: share };
  }

  // ── 공원 둘러보기: 그 날짜·시각에 열려 있는 곳 (park_guide.json = 「자주 묻는 질문정보」에서 뽑은 운영 시간) ──
  // 시각은 0~23. 밤 12시에 닫는 곳은 close 가 24로 적혀 있다. 값이 없는 항목은 null 로 돌려 화면이 그 줄을 숨긴다.
  function within(open, close, hour) { return hour >= open && hour < close; }
  function inMonths(from, to, month) { return month >= from && month <= to; }
  function spotStatus(g, month, day, hour) {
    g = g || {};
    var out = { walk: null, rose: null, fountain: null, lawn: null, shopMain: null, shopOutdoor: null };
    var w = g.walk;
    if (w) {
      var all = within(w.open, w.close, hour);
      var late = !all && !!(w.late && w.late.length && w.late_close) && within(w.open, w.late_close, hour);
      out.walk = { open: all || late, lateOnly: late, until: all ? w.close : late ? w.late_close : null, from: w.open };
    }
    var r = g.rose;
    if (r) out.rose = { open: r.open === null ? null : within(r.open, r.close, hour), until: r.close, from: r.open, season: inMonths(r.bloom_from, r.bloom_to, month) };
    var f = g.fountain;
    if (f) { var fs = inMonths(f.month_from, f.month_to, month); out.fountain = { season: fs, open: fs && within(f.open, f.close, hour), until: f.close, from: f.open }; }
    var l = g.lawn;
    if (l) { var md = month * 100 + day; out.lawn = { season: md >= l.from[0] * 100 + l.from[1] && md <= l.to[0] * 100 + l.to[1] }; }
    var s = g.shop;
    if (s && s.main_open !== null) out.shopMain = { open: within(s.main_open, s.main_close, hour), until: s.main_close, from: s.main_open };
    if (s && s.outdoor_open !== null) out.shopOutdoor = { open: within(s.outdoor_open, s.outdoor_close, hour), until: s.outdoor_close, from: s.outdoor_open };
    return out;
  }

  // ── 주차장별 만차 기록 (parking_zones.json = 「주차장 혼잡도 정보」) ──
  // 만차로 기록된 날이 많은 순서로 줄 세우고, 만차 기록이 몰린 시각(가장 많은 시각의 80% 이상)과 그 비중을 준다.
  function lotsSummary(z) {
    var zones = (z.zones || []).slice().sort(function (a, b) { return b.full_days - a.full_days || b.full_share - a.full_share; });
    var byHour = z.full_by_hour || [], max = Math.max.apply(null, byHour.concat(0));
    var total = byHour.reduce(function (a, b) { return a + b; }, 0);
    var hot = [], hotSum = 0;
    byHour.forEach(function (v, h) { if (max > 0 && v >= 0.8 * max) { hot.push(h); hotSum += v; } });
    return { zones: zones, maxDays: zones.length ? zones[0].full_days : 0, hotRanges: hourRanges(hot), hotShare: total ? hotSum / total : 0, total: total };
  }

  return {
    parkDayIndex: parkDayIndex, hourRanges: hourRanges, rangesText: rangesText, parkLevel: parkLevel, parkAdvice: parkAdvice,
    spotStatus: spotStatus, lotsSummary: lotsSummary,
    whatIf: whatIf,
    nowcast: nowcast,
    parkingFee: parkingFee,
    buildIcs: buildIcs, shareText: shareText,
    baseline: baseline,
    OCC: OCC, occupancyPct: occupancyPct,
    HOLIDAYS: HOLIDAYS, dayType: dayType, levelOf: levelOf, arrivalAdvice: arrivalAdvice, arrivalPlan: arrivalPlan, audienceProfile: audienceProfile, suggestTransport: suggestTransport,
    exitPlan: exitPlan, exitModeActive: exitModeActive, parseLive: parseLive, outflow10: outflow10
  };
});
