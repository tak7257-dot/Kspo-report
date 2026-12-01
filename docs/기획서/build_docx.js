// 기획서(docx) 만들기: 공식 양식(붙임1) 항목 순서 그대로. 숫자는 facts.json(분석 결과 파일에서 뽑은 값)에서만 가져온다.
// 실행: python tools/proposal_facts.py && node docs/기획서/build_docx.js
// 출력: docs/기획서/기획서.docx (앱 이름은 APP_NAME)
const fs = require('fs'), path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle,
  AlignmentType, HeadingLevel, ImageRun, PageBreak, LevelFormat, Footer, PageNumber, ExternalHyperlink, VerticalAlign,
} = require('docx');

const DIR = __dirname;
const F = JSON.parse(fs.readFileSync(path.join(DIR, 'facts.json'), 'utf8'));
const v = k => { if (!(k in F)) throw new Error('facts.json 에 없음: ' + k); return F[k].value; };
const n = x => Number(x).toLocaleString('ko-KR');
const pct = x => Math.round(x * 100) + '%';
const URL_SITE = 'https://tak7257-dot.github.io/Kspo-report/';
const URL_REPO = 'https://github.com/tak7257-dot/Kspo-report';
const ZONE = F['전체구역'] ? F['전체구역'].value : null;   // 입출차정보(전체구역) 분석 결과 (받는 중이면 없음)
// 앱 이름은 팀 결정 전(올리로움 / 덜붐빌때). 정해지면 이 두 줄만 바꾼다.
const APP_NAME = process.env.APP_NAME || '올리로움';
const APP_TAGLINE = '몇 시에 가면 여유로운지 알려 주는 올림픽공원 주차 안내';
const BETA_LIVE = process.env.BETA_LIVE !== '0';   // 2026-11-30 beta(올리로움)를 공개 주소에 배포함

// ── 모양 ──
const FONT = '맑은 고딕';
const BRAND = '000000', INK = '000000', SUB = '333333', LINE = '000000', FILL = 'D9D9D9', TODO = 'FFF1A8';
const PAGE_W = 11906, MARGIN = 1134, CONTENT_W = PAGE_W - MARGIN * 2;   // A4, 여백 2cm

// 글 조각: 문자열, 또는 {t, b(굵게), c(색), todo(채울 칸)}
const run = s => typeof s === 'string' ? new TextRun({ text: s, font: FONT })
  : s.todo ? new TextRun({ text: `[채움: ${s.todo}]`, font: FONT, bold: true, shading: { type: ShadingType.CLEAR, fill: TODO, color: 'auto' } })
  : s.link ? new ExternalHyperlink({ link: s.link, children: [new TextRun({ text: s.t, font: FONT, color: '000000', underline: {} })] })
  : new TextRun({ text: s.t, font: FONT, bold: !!s.b, color: s.c, size: s.size });
const P = (parts, o = {}) => new Paragraph({ children: [].concat(parts).map(run), spacing: { after: 80, line: 300 }, ...o });
const B = (parts, level = 0) => new Paragraph({ children: [].concat(parts).map(run), numbering: { reference: 'dot', level }, spacing: { after: 40, line: 290 } });
const H1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })] });
const H2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })] });
const note = t => P([{ t, c: SUB, size: 18 }], { spacing: { after: 120 } });

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border };
function table(widths, rows, { head = true, size = 19 } = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((r, i) => new TableRow({
      tableHeader: head && i === 0,
      children: r.map((cell, ci) => new TableCell({
        width: { size: widths[ci], type: WidthType.DXA }, borders,
        shading: head && i === 0 ? { type: ShadingType.CLEAR, fill: FILL, color: 'auto' } : undefined,
        margins: { top: 50, bottom: 50, left: 90, right: 90 }, verticalAlign: VerticalAlign.CENTER,
        children: [].concat(cell).map(c => new Paragraph({
          children: [].concat(c).map(x => typeof x === 'string'
            ? new TextRun({ text: x, font: FONT, size, bold: head && i === 0 })
            : x.todo ? run(x) : new TextRun({ text: x.t, font: FONT, size, bold: x.b || (head && i === 0), color: x.c })),
          spacing: { after: 0, line: 260 },
        })),
      })),
    })),
  });
}
const img = (file, w, h) => new ImageRun({ type: 'png', data: fs.readFileSync(path.join(DIR, 'img', file)), transformation: { width: w, height: h } });
function imageRow(items) {   // [파일, 설명] 여러 개를 테두리 없는 표로 나란히
  const w = Math.floor(CONTENT_W / items.length), none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  return new Table({
    width: { size: w * items.length, type: WidthType.DXA }, columnWidths: items.map(() => w),
    rows: [new TableRow({ children: items.map(([file, cap, pw, ph]) => new TableCell({
      width: { size: w, type: WidthType.DXA }, borders: { top: none, bottom: none, left: none, right: none },
      children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [img(file, pw, ph)] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 40 }, children: [new TextRun({ text: cap, font: FONT, size: 17, color: SUB })] })],
    })) })],
  });
}

// ── 숫자 ──
const nc = v('예보검증');
const row = (k, now, target) => nc[k].find(r => r.now === now && r.target === target);
const wk15 = row('weekend', 15, 18), wd17 = row('weekday', 17, 20), wk12 = row('weekend', 12, 18);
const showMin = v('공연시간_중앙값');
const U = k => v('사용률_' + k);
const CAP = n(v('FAQ_capacity'));
const ASK = t => ({ todo: '확인: ' + t });   // 팀이 확인해야 할 칸

// 화면 캡처: beta_*.png 가 있으면 넣고, 없으면 노란 자리표시
const SHOTS = [['beta_2_답.png', '공연 날 답'], ['beta_5_나들이.png', '나들이 답'], ['beta_3_둘러보기.png', '공원 둘러보기'], ['beta_4_먼저차는.png', '먼저 차는 주차장']];
function shots() {
  if (SHOTS.every(([f]) => fs.existsSync(path.join(DIR, 'img', f)))) return imageRow(SHOTS.map(([f, c]) => [f, c, 118, 256]));
  return table(SHOTS.map(() => Math.floor(CONTENT_W / SHOTS.length)), [SHOTS.map(([, c]) => [{ todo: `화면 캡처: ${c}` }])], { head: false, size: 18 });
}

// ── 기획 요약서 (1장) ──
const summary = [
  P([{ t: '붙임1', b: true }], { spacing: { after: 60 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, border: { top: { style: BorderStyle.SINGLE, size: 8, color: '000000', space: 4 }, bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000', space: 4 }, left: { style: BorderStyle.SINGLE, size: 8, color: '000000', space: 4 }, right: { style: BorderStyle.SINGLE, size: 8, color: '000000', space: 4 } },
    children: [new TextRun({ text: '2026년도 공공데이터 활용 경진대회 기획서', font: FONT, bold: true, size: 32 })] }),
  P([{ t: '활용사례명: ', b: true }, APP_NAME + ' (' + APP_TAGLINE + ')'], { spacing: { after: 40 } }),
  // 참가자 이름은 공개 저장소에 두지 않는다: 제출본을 만들 때 PARTICIPANT 로 넣는다
  P([{ t: '참가자: ' }, process.env.PARTICIPANT ? { t: process.env.PARTICIPANT } : { todo: '개인/팀명' }], { spacing: { after: 160 } }),
  H1('o 기획 요약서 (1장 이내)'),
  H2('1. 활용사례명'),
  P(`${APP_NAME}: 공연을 보러 가는 날도, 그냥 공원에 놀러 가는 날도 "몇 시에 가면 주차가 여유로운지"를 답해 주는 올림픽공원 주차 안내 휴대폰 웹 서비스`),
  H2('2. 사용한 공공데이터명 (모두 한국체육산업개발주식회사, 공공데이터포털)'),
  table([3700, 5938], [
    ['데이터', '쓰임'],
    ['올림픽공원 차량입출차, 공연, 날씨정보 등 연계 데이터 (2025)', '시간대별 주차칸 사용률, 공연 규모·요일·비에 따른 차이: 답의 핵심'],
    ['올림픽공원 실시간 주차현황', '공연 당일 "지금 주차장" 값으로 답을 다시 계산'],
    ['올림픽공원 입출차 정보 (2024-07)', '공연이 끝난 뒤 출차가 줄어드는 모양(나가기 안내)'],
    ['주차장 혼잡도 정보', '만차 기록으로 본 "먼저 차는 주차장" 순서'],
    ['올림픽공원 공연정보 (공연행사정보 API)', '공연 길이(끝나는 시각 추정)'],
    ['올림픽공원 공연장 실감형 콘텐츠', '공연장 3D, KSPO DOME 구역별 시야'],
    ['자주 묻는 질문정보', '주차칸 수·요금, 매점 운영시간·화장실·음수대·분실물 연락처·지하철 출구'],
  ], { size: 18 }),
  H2('3. 요약'),
  P(`켤 때마다 세 가지만 묻는다: 무엇을 하러 가는지(공연/나들이), 차를 가져가는지(차/차 없이/고민), 공연이면 공연장·날짜·시작 시각. 그러면 2025년 기록으로 본 주차칸 사용률로 "몇 시까지 오면 여유로운지"를 답한다. 공연 당일에는 실시간 주차현황으로 답을 다시 계산하고, 끝날 무렵에는 "20분 쉬었다 나가면 같이 나가는 차가 ${v('출차_20분')}%로 준다"는 나가기 안내를 띄운다. 공원 둘러보기(매점·화장실·음수대), 먼저 차는 주차장, 공연장 3D 미리보기도 함께 준다.`),
  H2('4. 기대효과'),
  B([{ t: '관람객·방문객: ', b: true }, '붐비는 시각을 피해 오고 나가며, 공연 날은 늦지 않게, 나들이 날은 여유로운 시간에 온다. 처음 오는 사람도 공원 편의시설을 미리 안다.']),
  B([{ t: '기관: ', b: true }, '공연 날·요일별 주차 혼잡과 출차 몰림을 숫자로 보여 주어 안내 인력·주차 운영 계획의 근거가 된다. 정적 웹이라 운영비가 들지 않는다.']),
  B([{ t: '공공데이터: ', b: true }, '7종의 기관 데이터를 하나의 질문("몇 시에 갈까?")으로 묶은 활용 사례. 부족한 데이터는 추가 개방 의견으로 정리했다.']),
  new Paragraph({ children: [new PageBreak()] }),
];

// ── 상세 기획서 ──
const detail = [
  H1('o 상세 기획서 (10장 이내)'),
  H2('1. 활용사례 개요'),
  P([{ t: '1-1. 활용사례 명  ', b: true }, `${APP_NAME}: ${APP_TAGLINE}`]),
  P([{ t: '1-2. 활용사례 기능, 특징 등 세부내용', b: true }]),
  table([2300, 4500, 2838], [
    ['기능', '이용자가 얻는 것', '쓰는 공공데이터'],
    ['시작 흐름 세 장', '목적(공연/나들이) → 차를 가져가는지(차/차 없이/고민이에요) → 공연 정보. 지난번 선택은 한 번에 다시 보기', '—'],
    ['답 (공연 날)', '늦지 않게 오는 권장 도착 시각과 그때 주차장 상태(여유/붐빔/거의 만차). 고민이라고 하면 차와 지하철 중 하나를 권함', '연계 데이터, 자주 묻는 질문정보'],
    ['오늘이면 지금 기준', '오늘 공연이면 지난 시각 대신 지금 상황으로, 13시부터는 실시간 대수로 다시 계산한 답 하나만 보여 줌', '실시간 주차현황 + 연계 데이터'],
    ['나들이 (공연 없이)', '요일별로 주차장이 여유로운 시간과 가장 붐비는 시간', '연계 데이터'],
    ['주차장, 언제 붐비나요', '시간대 막대(여유·붐빔·거의 만차)', '연계 데이터'],
    ['끝나고 언제 나갈까', '10·20·30분 뒤 출차 비율, 20분 타이머', '입출차 정보, 공연정보'],
    ['공원 둘러보기', '그 시각에 갈 만한 곳(지도 링크), 매점 운영시간, 화장실·음수대, 분실물 연락처', '자주 묻는 질문정보'],
    ['먼저 차는 주차장', '만차 기록이 많은 주차장 순서와 시각대', '주차장 혼잡도 정보'],
    ['공연 날 하루·구역별 시야', '도착→공연→끝→출차 단계별 3D, KSPO DOME 대표 시점 8곳', '실감형 콘텐츠'],
    ['일정표·캘린더·홈 화면', '캘린더 파일(.ics)·공유 문구, 홈 화면에 두면 전파가 약해도 열림', '—'],
  ], { size: 18 }),
  P('', { spacing: { after: 60 } }),
  shots(),
  P([{ t: '1-3. 활용사례 서비스 확인 방법', b: true }], { spacing: { before: 160, after: 80 } }),
  new Paragraph({ spacing: { after: 60 }, children: [img('qr_서비스.png', 84, 84), new TextRun({ text: '   휴대폰 카메라로 찍으면 바로 열려요', font: FONT, size: 18, color: SUB })] }),
  B([{ t: '웹 주소: ', b: true }, { t: URL_SITE, link: URL_SITE }, ': 휴대폰·컴퓨터 브라우저에서 바로 열림(설치·로그인 없음). 공유 → "홈 화면에 추가"로 앱처럼 쓸 수 있음.']),
  B([{ t: '소스 코드: ', b: true }, { t: URL_REPO, link: URL_REPO }, ': 분석 파이프라인, 화면, 자동 배포 설정을 공개해 그대로 재현할 수 있음.']),
  ...(BETA_LIVE ? [] : [P([ASK('beta를 GitHub에 올려 위 공개 주소가 이 기획서의 화면과 같아진 뒤 제출')])]),

  H2('2. 활용사례의 독창성'),
  P([{ t: '2-1. 활용 공공데이터', b: true }]),
  table([3000, 1000, 1800, 2138, 1700], [
    ['데이터 (공공데이터포털 번호)', '형태', '규모', '가공', '이용허락범위'],
    ['차량입출차, 공연, 날씨정보 등 연계 데이터 (15164822)', 'API', `${n(v('m25_시간대수'))}개 시간대 (2025)`, `결함일 ${v('결함일수')}일 제외, 사용률·공연 규모별 분포`, '제한 없음'],
    ['실시간 주차현황 (15168686)', 'API', '웹이 직접 호출', '같은 시각 2025년 값 대비 편차', '제한 없음'],
    ['입출차 정보 (15138735)', 'CSV', `${n(v('입출차2024_건수'))}건 (2024-07)`, '10분 단위 출차 대수', '제한 없음'],
    ['주차장 혼잡도 정보 (15164156)', 'CSV', `${v('만차기록_일수')}일 기록`, '주차장별 만차 기록 비중', '제한 없음'],
    ['공연정보 (3037877)', 'API', `${n(v('공연정보_건수'))}건`, `공연 시간 ${n(v('공연시간_표본'))}건 → 중앙값`, '공공누리 제1유형'],
    ['공연장 실감형 콘텐츠 (15127487)', 'GLB/DAE', `공연장 ${v('3D_공연장수')}곳`, '웹용 경량화(Draco)', '제한 없음'],
    ['자주 묻는 질문정보 (15089962)', 'CSV', '문답 49건', '주차·편의시설 사실만 추출', '제한 없음'],
  ], { size: 17 }),
  note('출처: 한국체육산업개발주식회사, 공공데이터포털(www.data.go.kr). 공공누리 표시가 없는 홈페이지 자료(공연 일정, 주차장 위치 등)는 가져오지 않고 링크로만 연결했다.'),

  P([{ t: '2-2. 사례를 활용하게 된 배경 및 활용 우수성', b: true }]),
  P([{ t: '배경. ', b: true }, `올림픽공원 주차장(자주 묻는 질문정보 기준 약 ${CAP}칸)은 KSPO DOME을 비롯한 여러 공연장과 공원 나들이객이 함께 쓴다. 방문객은 "차를 가져가도 될까?", "몇 시에 가야 하나?", "끝나고 언제 빼야 덜 막히나?"를 매번 감으로 정한다. 기관 데이터를 분석해 보니 혼잡은 공연이 있는지, 요일, 시각에 따라 크게 다르다.`]),
  table([5000, 4638], [
    ['2025년 연계 데이터에서 찾은 사실', '서비스에 쓴 방식'],
    [`주말·휴일 공연 날 주차칸 사용률(중앙값) 15시 ${U('주말_15시').median}%, 18시 ${U('주말_18시').median}%, 21시 ${U('주말_21시').median}%: 오후에 이미 많이 찬다`, '시작 1시간 전 도착을 기본으로, 그때 85%를 넘으면 한 시간 더 일찍'],
    [`같은 시각 공연 없는 날 대비 주말 ${v('주말_저녁최고시')}시 ${v('주말_저녁최고배')}배, 평일 ${v('평일_저녁최고시')}시 ${v('평일_저녁최고배')}배`, '공연 날과 나들이 날을 나눠 답함'],
    [`관객 수와 하루 최대 주차의 상관 ${v('관객_피크_상관')}(약함). 공연 날 관객 ${n(v('관객_범위').min)}~${n(v('관객_범위').max)}명`, '같은 규모 공연 날 "넷 중 셋은 이보다 덜 찼다"는 값(붐비는 날 기준)으로 보수적으로 답함'],
    [`비 온 ${v('비_시간수')}시간은 평균 ${v('비_보정률')}% 적음`, '비 오는 날 보정'],
    [`출차가 가장 몰린 10분 대비 20분 뒤 ${v('출차_20분')}% (2024-07 저녁 ${v('출차_저녁수')}일)`, '"20분 쉬었다 나가기" 안내와 타이머'],
    [`만차 기록(${v('만차기록_일수')}일) 비중: ${v('만차_순서').slice(0, 3).join(', ')} 순`, '"먼저 차는 주차장" 순서'],
  ], { size: 18 }),
  P([{ t: '활용 우수성. ', b: true }, `데이터의 결함을 먼저 찾아 고쳤다. 기록이 20시간 미만이거나 낮에도 새벽 수준인 ${v('결함일수')}일을 빼고, 7→8월 사이 하루 피크가 ${v('8월_급변')}로 급변한 8~9월은 집계 범위가 바뀐 것으로 보고 사용률 계산에서 뺐다. 7종의 기관 데이터를 "몇 시에 갈까?" 하나의 질문에 맞춰 묶었다.`], { spacing: { before: 100, after: 80 } }),
  P([{ t: '다른 서비스와의 차별점', b: true }]),
  B([{ t: '질문 세 개로 시작한다. ', b: true }, '지도나 표를 해석하게 하지 않고, 목적·차·공연만 물은 뒤 답 하나를 준다. 계산 방법과 자료 이름은 "어떻게 계산했나요" 한 곳에 모았다.']),
  B([{ t: '공연 날과 나들이 날 모두. ', b: true }, '공연 관람객뿐 아니라 평소 공원 방문객에게도 요일별 여유 시간을 알려 준다.']),
  B([{ t: '과거 + 실시간을 묶은 오늘 답. ', b: true }, `2025년 공연 날로 되짚어 보니, 실시간 대수로 보정하면 주말 15시에 18시를 예상할 때 오차가 ${pct(wk15.err_past)}에서 ${pct(wk15.err_corrected)}로, 평일 17시에 20시를 예상할 때 ${pct(wd17.err_past)}에서 ${pct(wd17.err_corrected)}로 줄었다.`]),
  B([{ t: '들어올 때부터 나갈 때까지. ', b: true }, '공연이 끝날 무렵 나가기 안내와 타이머, 기다리는 동안 갈 수 있는 곳까지 이어 준다.']),
  B([{ t: '정직한 답. ', b: true }, '"실제와 다를 수 있다", "주차장 위치는 공공데이터에 없다"처럼 모르는 것을 함께 적는다. 공공데이터만 쓴다.']),

  H2('3. 활용사례의 구체성'),
  P([{ t: '답을 정하는 방법', b: true }]),
  B(`주차칸 사용률 = 주차장 안 차량 수 ÷ 안내된 주차칸 수(${CAP}칸). 70%를 넘으면 "붐빔", 85%를 넘으면 "거의 만차"(빈칸을 찾아 도는 시간이 길어지기 시작하는 수준으로, 주차 관리에서 흔히 쓰는 기준). 2025년 공연 날 17~20시 가운데 85%를 넘은 시간은 ${v('사용률_85넘는_저녁비율')}%였다.`),
  B('공연 규모 반영: 2025년 공연 날의 관람객 수와 시각별 사용률로 식을 맞추고, 고른 공연장의 대표 관람객 수(KSPO DOME 11,000 · 핸드볼경기장 5,000 · 우리금융아트홀·수변무대 2,500 · 88잔디마당 16,500명)를 넣어 그 크기 공연 날의 붐비는 날(넷 중 셋은 이보다 덜 참) 값을 쓴다. 원본에 공연장 이름이 없어 대표 관람객 수는 2025년 기록에서 어림한 값이다. 관람객 수가 사용률을 설명하는 정도는 시각마다 달라 낮에는 작고 공연 직전 저녁에 크다(결정계수 최대 주말 18시 0.51, 평일 21시 0.75). 그래서 평균이 아니라 붐비는 날 기준을 쓴다. 평일과 주말·공휴일을 따로 본다.'),
  B('권장 도착 = 시작 1시간 전이 기본. 그때 85%를 넘으면 한 시간 더 일찍(최대 2시간 전). 차로 간다고 고른 사람에게는 지하철을 권하지 않고, "고민이에요"를 고르면 권한 시각에도 거의 만차일 때만 지하철을 권한다.'),
  B(`오늘 공연이면 지금 시각을 따진다. 13시부터는 실시간 주차 대수 ÷ 2025년 공연 날 같은 시각 주차 대수(중앙값)로 편차를 구해 남은 4시간을 다시 계산하고, 그 답 하나만 보여 준다. 실시간 값이 칸 수를 넘으면 숫자 대신 "꽉 찼어요"로 보여 준다. 12시에 적용하면 오차가 오히려 커져(주말 ${pct(wk12.err_past)} → ${pct(wk12.err_corrected)}) 13시부터만 쓴다.`),
  B('나들이 = 2025년 요일별 기록의 평균. 그 요일 가장 붐비는 시각의 90% 이상이면 "가장 붐빔", 75% 이하면 "여유". 공휴일은 일요일 기록으로 대신한다.'),
  B(`나가기 = 출차가 가장 몰린 10분을 100%로 10분 뒤 ${v('출차_10분')}%, 20분 뒤 ${v('출차_20분')}%, 30분 뒤 ${v('출차_30분')}%. 출구 대기 시간이 아니라 빠져나간 차의 수임을 화면에 밝힌다. 공연 길이는 공연정보의 중앙값 ${showMin.join('·')}분.`),
  P([{ t: '되짚어 본 주차 대수 예상 오차 (2025년 공연 날, 오차 중앙값)', b: true }], { spacing: { before: 100, after: 60 } }),
  table([2400, 1800, 1800, 1800, 1838], [
    ['예상 (지금 → 맞힐 시각)', '표본', '과거 기록만', '실시간 보정', '변화'],
    ...[['weekend', 13, 17], ['weekend', 15, 18], ['weekend', 17, 20], ['weekday', 13, 17], ['weekday', 15, 18], ['weekday', 17, 20]].map(([k, a, t]) => {
      const r = row(k, a, t);
      return [`${k === 'weekend' ? '주말·휴일' : '평일'} ${a}시 → ${t}시`, `${r.days}일`, pct(r.err_past), pct(r.err_corrected), `${Math.round((r.err_corrected - r.err_past) * 100)}%p`];
    }),
  ], { size: 18 }),
  P([{ t: '빈틈을 막은 부분', b: true }], { spacing: { before: 100, after: 60 } }),
  B(`칸 수(${CAP})는 안내 문구의 어림값이라 차량을 세는 범위와 다를 수 있다. 2025년 공연 날 시간대의 ${v('사용률_100넘는_시간비율')}%는 100%를 넘었고, 이를 화면에 밝힌다.`),
  B('"먼저 차는 주차장"은 기록이 남은 날만 모은 경향이며, 그날 자리가 있는지와 주차장 위치는 알 수 없다고 밝힌다(위치는 홈페이지 교통·주차 안내로 연결).'),
  B('실시간 숫자는 저장본을 쓰지 않는다(지난 숫자를 지금처럼 보여 주지 않음). 공원 운영 시간은 바뀔 수 있다고 적는다.'),
  B('품질: 판단 로직 테스트 42개와 화면 점검 51개(컴퓨터·휴대폰·다크 모드, 차/차 없이/고민, 나들이, 실시간, 저장소 차단, 오프라인)를 자동으로 돌려 모두 통과했다.'),

  H2('4. 사례의 활용 적절성 (사회적 가치)'),
  B([{ t: '혼잡 분산: ', b: true }, `공연 날 주말 오후 주차칸이 ${U('주말_15시').median}%까지 차는 시간에 도착이 몰린다. 권장 도착 시각과 "20분 쉬었다 나가기"는 같은 수의 차를 시간에 나눠 진입·출차 정체를 줄인다.`]),
  B([{ t: '대중교통 전환: ', b: true }, '차를 정하지 못한 사람에게 거의 만차인 날은 지하철을 권한다.']),
  B([{ t: '평소 공원 이용 개선: ', b: true }, '나들이 방문객에게 요일별 여유 시간과 매점·화장실·음수대를 알려 공원 이용 편의를 높인다.']),
  B([{ t: '기관 운영 근거: ', b: true }, '같은 분석으로 운영자용 리포트(공개 저장소 output/report.html)도 만들어 공연 날 안내 인력 배치와 주차 운영에 쓸 수 있다.']),
  B([{ t: '공공데이터 신뢰: ', b: true }, '답과 함께 근거와 한계를 밝혀, 공공데이터 기반 안내가 "왜 이런 답인지" 설명할 수 있음을 보인다.']),

  H2('5. 실현가능성 및 기타'),
  P([{ t: '추진 일정 및 개발·운영 계획', b: true }]),
  table([1700, 7938], [
    ['시기', '내용'],
    ['11/17~20', '공공데이터 수집·정리·분석 파이프라인, 운영자 리포트, 공연장 3D 변환'],
    ['11/23~26', '공연 날 답 카드, 실시간 주차·오늘 답, 나가기 안내, 근거 공개, 홈 화면에 두기'],
    ['11/27~30', '시작 흐름 세 장, 나들이 모드, 공원 둘러보기, 먼저 차는 주차장, 주차칸 사용률·공연 규모 반영'],
    ['12/1', '제출'],
  ], { size: 18 }),
  B('정적 웹(GitHub Pages) + 자동화(GitHub Actions): main에 올리면 자동 배포되고, 실시간 주차현황은 예약 실행으로 10분 간격 기록을 쌓는다. 서버·DB가 없어 운영비 0원.'),
  B('인증키는 코드와 웹에 넣지 않는다(실시간 주차현황은 기관이 공개한 웹용 키만 사용).'),
  P([{ t: '서비스 유지 계획 (2028년까지)', b: true }], { spacing: { before: 100, after: 60 } }),
  B('쌓이는 실시간 기록과 새로 공개되는 연도 자료로 해마다 사용률·요일별 패턴을 다시 계산한다(분석 스크립트 한 번 실행). 공휴일은 2028년까지 반영.'),
  B('수상 시 원천 소스(공개 저장소) 제공과 2028년까지 운영 협조에 동의한다. 기관 서버로 옮길 때도 정적 파일 복사로 끝난다.'),
  P([{ t: '한계 (정직하게 밝힘)', b: true }], { spacing: { before: 100, after: 60 } }),
  B('공연장마다의 실제 차이는 알 수 없어 관람객 규모 어림값으로 나눈다(연계 데이터의 공연과 공연장을 이을 날짜 있는 자료가 없음. 대관정보 717건은 날짜 칸이 비어 있음).'),
  B('시간대별 주차 기록은 2025년치만 공개돼 있다. 지하철·버스 혼잡 데이터가 없어 지도 앱으로 넘긴다.'),
  P([{ t: '추가 개방이 필요한 공공데이터 (의견)', b: true }], { spacing: { before: 100, after: 60 } }),
  B([{ t: '주차장 구역별 면수와 실시간 주차현황의 집계 범위: ', b: true }, '사용률의 분모가 정확해지고 100%를 넘는 문제가 사라진다.']),
  B([{ t: '주차장 혼잡도 정보의 위치(어느 문 쪽인지)와 주차장 위치: ', b: true }, '"어디에 대면 되는지"까지 안내할 수 있다.']),
  B([{ t: '대관정보에 행사 일자·시작 시각: ', b: true }, '공연장별 안내와 공연이 겹치는 날 구분이 가능하다.']),
  B([{ t: '입출차정보(전체구역)의 파일 제공: ', b: true }, '241만 건이 API로만 열려 있어(한 번에 1만 건, 호출 간격 제한, 잦은 응답 시간 초과) 6시간 넘게 받아도 절반(242쪽 중 117쪽)에 그쳐 이번 분석에 쓰지 못했다. 연 단위 파일이면 문별 주차 흐름을 분석할 수 있다.']),
  B([{ t: '편의시설(화장실·음수대·매점) 위치 좌표: ', b: true }, '지금은 자주 묻는 질문정보의 글로만 안내한다.']),
  P([{ t: '도구와 라이선스', b: true }], { spacing: { before: 100, after: 60 } }),
  B('기획·분석·개발 과정에서 AI 코딩 도구(Claude Code)를 보조로 사용했다. 모든 수치는 공개 저장소의 코드로 공공데이터에서 다시 계산할 수 있고, 기획서의 숫자는 분석 결과 파일에서 자동으로 옮겼다(docs/기획서/숫자_출처.md).'),
  B('글꼴: DBT Sans(Pretendard 기반, SIL OFL 1.1), 아이콘 글씨 Jua(SIL OFL 1.1). 라이브러리: model-viewer·Draco(Apache-2.0) 등 자유 라이선스.'),
];

const doc = new Document({
  creator: APP_NAME, title: APP_NAME + ' 기획서', description: '2026년도 공공데이터 활용 경진대회 기획서',
  styles: {
    default: { document: { run: { font: FONT, size: 21, color: INK } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 30, bold: true, color: INK }, paragraph: { spacing: { before: 120, after: 120 }, keepNext: true, outlineLevel: 0,
          } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 24, bold: true, color: '000000' }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: 'dot', levels: [
    { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } },
    { level: 1, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 240 } } } },
  ] }] },
  sections: [{
    properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [APP_NAME + ' · ', PageNumber.CURRENT], font: FONT, size: 16, color: SUB })] })] }) },
    children: [...summary, ...detail],
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = process.env.OUT || path.join(DIR, '기획서.docx');   // 제출본은 저장소 밖에 만든다
  fs.writeFileSync(out, buf);
  console.log('→', out, Math.round(buf.length / 1024) + 'KB', ZONE ? '(전체구역 반영)' : '(전체구역 칸 비워 둠)');
});
