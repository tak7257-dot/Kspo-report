// 올리로움 화면 점검 — 실행: node tests/web/smoke.js
// tools/build_site.sh 결과물(공개 주소와 같은 파일)을 로컬 서버로 띄우고, 컴퓨터·휴대폰·다크·저장소 차단·오프라인에서 확인한다.
// 실시간 주차 API는 가짜 응답으로 바꿔 끼운다(실제 기관 서버를 부르지 않음).
const { chromium, devices } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process');

const PORT = 8790;
const NOW = new Date('2026-11-30T10:00:00+09:00');   // 테스트 기준 "오늘" (월요일)
const SAT = '2026-12-05';                              // 다가오는 토요일
const fails = [];
const check = (name, ok, extra = '') => { if (!ok) fails.push(name + (extra ? ' — ' + extra : '')); console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !extra ? '' : ' — ' + extra)); };

function serveDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'olli-'));
  execFileSync('sh', [path.resolve(__dirname, '../../tools/build_site.sh'), dir]);
  return dir;
}

// saved: 미리 고른 상태(다시 온 사람). 없으면 처음 온 사람
async function open(browser, opts = {}, { live = 'abort', hash = '', saved = null, blockStorage = false, now = NOW } = {}) {
  const ctx = await browser.newContext({ timezoneId: 'Asia/Seoul', serviceWorkers: 'block', ...devices['iPhone 13'], ...opts });
  if (blockStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  else if (saved) await ctx.addInitScript(s => { localStorage.setItem('dbt.v3', s); }, JSON.stringify(saved));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(now);
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.route('**/parkingorsApi.do*', r => live === 'abort' ? r.abort() : r.fulfill({ status: 200, contentType: 'text/html', body: live }));
  await page.goto(`http://localhost:${PORT}/index.html${hash}`);
  // 데이터를 다 읽고 첫 화면(방문 목적 또는 답 등)이 뜰 때까지 기다린다
  await page.waitForFunction(() => [...document.querySelectorAll('section.screen')].some(s => !s.hidden), null, { timeout: 20000 });
  await page.waitForTimeout(300);
  return page;
}
const text = (page, sel) => page.locator(sel).innerText();
const visible = page => page.evaluate(() => [...document.querySelectorAll('section.screen')].filter(s => !s.hidden).map(s => s.id));
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
async function setup(page, { goal = 'show', car = 'yes', date = SAT, start = 18, venue = null } = {}) {
  const pause = () => page.waitForTimeout(250);   // 장 사이 넘김 효과가 끝나기를 기다린다 (사람이 누르는 속도)
  await page.click(`#goal-${goal}`); await pause();
  await page.click(`#car-${car}`); await pause();
  if (await page.locator('#s-setup').isVisible()) {
    if (venue) { await page.click(`#s-setup button[data-venue="${venue}"]`); await pause(); }
    const d = page.locator(`#s-setup button[data-date="${date}"]`); if (await d.isVisible().catch(() => false)) { await d.click(); await pause(); }
    const s = page.locator(`#s-setup button[data-start="${start}"]`); if (await s.isVisible().catch(() => false)) { await s.click(); await pause(); }
    await page.click('#setup-done');
  }
  await page.waitForSelector('#answer-title:not(:empty)', { timeout: 8000 }).catch(async e => {
    console.log('  [진단]', await visible(page), JSON.stringify(await page.locator('#answer-title').textContent()), page.errors.join(' | '));
    throw e;
  });
}
const SHOW_SAVED = { mode: 'show', venue: 'kspo-dome', date: SAT, startHour: 18, startMinute: 0, rain: false, car: true };

(async () => {
  const dir = serveDir();
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY || 'http://127.0.0.1:9', bypass: 'localhost,127.0.0.1' } });
  try {
    // ── 시작 흐름 세 장 → 공연 날 답 (컴퓨터·휴대폰·다크) ──
    for (const [name, opts] of [['컴퓨터', { viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 }], ['휴대폰', {}], ['휴대폰 다크', { colorScheme: 'dark' }]]) {
      const page = await open(browser, opts);
      check(`${name}: 처음 오면 방문 목적부터`, (await visible(page)).includes('s-start'));
      await setup(page);
      check(`${name}: 차로 가요 → "오면 돼요" 답`, (await text(page, '#answer-title')).includes('오면 돼요'), await text(page, '#answer-title'));
      check(`${name}: 주차비 예상`, (await text(page, '#fee').catch(() => '')).includes('원'));
      check(`${name}: 주차장 길찾기`, (await text(page, '#maplinks').catch(() => '')).includes('주차장'));
      check(`${name}: 가로 스크롤 없음`, await noSideScroll(page));
      check(`${name}: 페이지 오류 없음`, page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }

    // ── 차를 고르는 세 갈래 ──
    {
      const page = await open(browser);
      await setup(page, { car: 'unsure' });
      const t = await text(page, '#answer-title');
      check('고민이에요 → 차나 지하철 중 하나를 권함', /차|지하철/.test(t), t);
      await page.context().close();
    }
    {
      const page = await open(browser);
      await setup(page, { car: 'no' });
      check('차 없이 가요 → 주차비를 보이지 않음', await page.locator('#fee').isHidden());
      check('차 없이 가요 → 페이지 오류 없음', page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }

    // ── 나들이 ──
    {
      const page = await open(browser);
      await setup(page, { goal: 'park', car: 'yes' });
      const t = await text(page, '#answer-title');
      check('나들이 → 여유로운 시간 답', t.includes('여유'), t);
      check('나들이 → 공원 둘러보기 링크', await page.locator('#to-guide').isVisible());
      check('나들이 → 페이지 오류 없음', page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }

    // ── 다시 온 사람: 답부터, 실시간 줄 ──
    {
      const page = await open(browser, {}, { saved: SHOW_SAVED, hash: '#home' });
      check('다시 온 사람: 답 화면', (await visible(page)).includes('s-home'));
      check('공연 날이 아니면 나가기 띠 숨김', await page.locator('#exit-band').isHidden());
      check('오늘이 아니면 실시간 줄 숨김', await page.locator('#live-line').isHidden());
      await page.context().close();
    }
    {
      const today = { ...SHOW_SAVED, date: '2026-11-30' };
      const at = new Date('2026-11-30T14:00:00+09:00');
      let page = await open(browser, {}, { saved: today, hash: '#home', live: '[{"parking_sum":1400}]', now: at });
      await page.waitForSelector('#live-line:not([hidden])', { timeout: 8000 }).catch(() => {});
      const l = await text(page, '#live-line').catch(() => '');
      check('오늘 공연: 실시간 사용률 (1,400대 ÷ 2,800칸 = 50%)', l.includes('50%'), l);
      await page.context().close();
      page = await open(browser, {}, { saved: today, hash: '#home', live: '[{"parking_sum":3100}]', now: at });
      await page.waitForSelector('#live-line:not([hidden])', { timeout: 8000 }).catch(() => {});
      const full = await text(page, '#live-line').catch(() => '');
      check('칸 수를 넘으면 숫자 대신 "꽉 찼어요"', full.includes('꽉') && !/1\d\d%/.test(full), full);
      await page.context().close();
    }

    // ── 나가기·둘러보기·먼저 차는 주차장·하루·일정표 ──
    {
      const page = await open(browser, {}, { saved: SHOW_SAVED, hash: '#exit', now: new Date('2026-12-05T20:05:00+09:00') });
      const t = await text(page, '#s-exit');
      check('나가기: 20분 타이머', t.includes('20분'));
      check('나가기: 출구 대기시간이 아님을 밝힘', t.includes('빠져나오는 데 걸리는 시간') || (await page.locator('#help').innerText()).includes('빠져나오는 데 걸리는 시간'));
      check('나가기: 페이지 오류 없음', page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }
    {
      const page = await open(browser, {}, { saved: SHOW_SAVED, hash: '#guide' });
      check('둘러보기: 갈 만한 곳', (await page.locator('#g-now li').count()) > 0);
      check('둘러보기: 출처(자주 묻는 질문정보) 표기', (await text(page, '#guide-foot')).includes('자주 묻는 질문정보'));
      check('둘러보기: 매점·화장실·음수대', (await text(page, '#g-fac-sect').catch(() => '')).length > 10);
      await page.goto(page.url().replace('#guide', '#lots')); await page.waitForTimeout(500);
      const lots = await text(page, '#s-lots');
      check('먼저 차는 주차장: 순서와 시각', lots.includes('P6') && /\d+~\d+시/.test(lots), lots.slice(0, 80));
      check('먼저 차는 주차장: 위치는 공공데이터에 없음을 밝힘', lots.includes('홈페이지'));
      await page.goto(page.url().replace('#lots', '#plan')); await page.waitForTimeout(500);
      check('일정표 화면', (await visible(page)).includes('s-plan'));
      await page.goto(page.url().replace('#plan', '#day')); await page.waitForTimeout(500);
      check('하루 미리 보기 화면', (await visible(page)).includes('s-day'));
      check('여러 화면: 페이지 오류 없음', page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }

    // ── 사용법·근거 문구 ──
    {
      const page = await open(browser, {}, { saved: SHOW_SAVED, hash: '#home' });
      const help = await page.locator('#help').innerText().catch(() => page.evaluate(() => document.getElementById('help').textContent));
      const h = help || await page.evaluate(() => document.getElementById('help').textContent);
      check('사용법: 붐비는 날 기준임을 밝힘(평균이 아님)', h.includes('붐비는 날') && !h.includes('기록의 평균으로 본 예상'));
      check('사용법: 주차칸 2,800', h.includes('2,800'));
      check('사용법: 세는 범위가 다를 수 있음', h.includes('범위가 다를 수'));
      await page.context().close();
    }

    // ── 저장소가 막힌 브라우저 ──
    {
      const page = await open(browser, {}, { blockStorage: true });
      await setup(page);
      check('저장소 차단: 답이 나옴', (await text(page, '#answer-title')).length > 2);
      check('저장소 차단: 페이지 오류 없음', page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }

    // ── 앱처럼 설치 (PWA): 설치 정보·아이콘, 한 번 연 뒤 인터넷 없이 열기 ──
    {
      const page = await open(browser, { serviceWorkers: 'allow' }, { saved: SHOW_SAVED, hash: '#home' });
      const base = `http://localhost:${PORT}/`;
      const mHref = await page.locator('link[rel="manifest"]').getAttribute('href', { timeout: 2000 }).catch(() => null);
      const man = mHref ? await (await page.request.get(base + mHref)).json() : {};
      check('설치: 이름 올리로움·단독 화면', man.short_name === '올리로움' && man.display === 'standalone', JSON.stringify(man).slice(0, 120));
      let iconsOk = (man.icons || []).length >= 3;
      for (const i of man.icons || []) { const r = await page.request.get(base + i.src); iconsOk = iconsOk && r.ok() && /png|svg/.test(r.headers()['content-type']); }
      check('설치: 아이콘 파일이 모두 열림', iconsOk);
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload(); await page.waitForSelector('#answer-title:not(:empty)');
      check('설치: 서비스 워커가 화면을 맡음', await page.evaluate(() => !!navigator.serviceWorker.controller));
      await page.context().setOffline(true);
      await page.reload(); await page.waitForSelector('#answer-title:not(:empty)', { timeout: 15000 }).catch(() => {});
      check('설치: 인터넷 없이도 답이 나옴', (await text(page, '#answer-title').catch(() => '')).length > 2);
      check('설치: 인터넷 없음 알림', await page.locator('#offline').isVisible());
      await page.context().setOffline(false);
      check('설치: 페이지 오류 없음', page.errors.length === 0, page.errors.join(' | '));
      await page.context().close();
    }
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(fails.length ? `\n${fails.length}개 실패` : '\nOK');
  process.exit(fails.length ? 1 : 0);
})();
