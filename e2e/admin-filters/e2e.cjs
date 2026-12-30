const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const APP = process.env.APP_URL || 'http://127.0.0.1:14184', API = process.env.API_URL || 'http://127.0.0.1:19012';
let bad = 0; const check = (n, ok, x = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && x ? '  -> ' + x : ''}`); };
const calls = () => fetch(`${API}/__calls`).then((r) => r.json());
const shot = (page, n) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }) : null);

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox'] });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const open = async (path) => { await page.goto(`${APP}${path}`); await page.waitForLoadState('networkidle'); };
  const body = () => page.locator('tbody').innerText();
  await page.goto(`${APP}/admin/login`);
  await page.locator('input[type="email"], input[name="email"], #admin-email').first().fill('admin@x.com');
  await page.fill('#admin-password', 'whatever');
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(/\/admin$/); await page.waitForLoadState('networkidle');

  // ── Dashboard ──
  const main = () => page.locator('main').innerText();
  let text = await main();
  for (const gone of ['Needs attention', 'Migrations over time', 'Total Migrations', 'Active Now', 'Avg Turnaround', 'Avg Processing', 'Overall Migration Outcomes'])
    check(`[dashboard] no "${gone}"`, !text.toLowerCase().includes(gone.toLowerCase()));
  const rate = page.getByRole('region', { name: 'Migration Success Rate' }), time = page.getByRole('region', { name: 'Migration Processing Time' });
  check('[dashboard] success rate per pair, best first, none for a pair without migrations', /Beta[\s\S]*100\.0%[\s\S]*Alpha[\s\S]*50\.0%/.test(await rate.innerText()) && !/Gamma/.test(await rate.innerText()), await rate.innerText());
  check('[dashboard] processing time, slowest first, under a minute shown', /Alpha[\s\S]*30 min[\s\S]*Beta[\s\S]*<1 min/.test(await time.innerText()), await time.innerText());
  check('[dashboard] the pair table stays', /Pair-wise Migration Breakdown/.test(text) && /Migrations by Pair/.test(text));
  await shot(page, 'dashboard');
  const c0 = await calls();
  check('[dashboard] no longer asks for the removed parts', !c0.some((c) => /analytics\/(summary|trend|attention)/.test(c.path)));
  await page.getByRole('button', { name: '7 days' }).click(); await page.waitForLoadState('networkidle');
  await rate.getByText('75.0%').waitFor({ timeout: 5000 }).catch(() => {});
  check('[dashboard] the date filter changes both charts', /75\.0%/.test(await rate.innerText()) && /12 min/.test(await time.innerText()) && /last 7 days/.test(await time.innerText()));
  const c1 = (await calls()).filter((c) => c.path.endsWith('/pairs')).pop();
  check('[dashboard] dates are sent as a 7-day window', Math.round((new Date(c1.q.to) - new Date(c1.q.from)) / 864e5) === 7);
  await page.locator('main button', { hasText: 'All pairs' }).first().click(); await page.getByRole('option', { name: /MYOB to QBO Beta/ }).click(); await page.waitForLoadState('networkidle');
  await time.getByText('No migrations have finished').waitFor({ timeout: 5000 }).catch(() => {});
  const c2 = (await calls()).filter((c) => c.path.endsWith('/pairs')).pop();
  check('[dashboard] pair and dates are combined', c2.q.pairId === 'p2' && !!c2.q.from);
  check('[dashboard] empty selection says so', /No migrations have finished/.test(await time.innerText()) && /No migrations were created/.test(await rate.innerText()));
  await open('/admin?range=custom&from=2026-11-10');
  check('[dashboard] unfinished custom range explains itself and shows no numbers', /Select both/.test(await main()) && (await rate.count()) === 0);
  await fetch(`${API}/__fail?on=1`); await open('/admin');
  check('[dashboard] a failed load is an error, not "no data"', /Could not load the migration numbers/.test(await main()) && (await rate.count()) === 0);
  await fetch(`${API}/__fail?on=0`);

  // ── Migrations list ──
  await open('/admin/migrations'); text = await body();
  check('[list] default shows migrations only', /Cust RUNNING/.test(text) && /Cust PARTIAL/.test(text) && /Cust COMPLETED/.test(text) && /Cust FAILED/.test(text) && !/DRAFT|PAYMENT|DATA_COUNT/.test(text), text);
  await shot(page, 'migrations');
  const status = page.getByRole('group', { name: 'Status' });
  // The new list has arrived: its request is done and the header counts this many.
  const rowsAre = async (n) => { await page.waitForTimeout(150); await page.locator('main').getByText(new RegExp(`^${n} migrations?$`)).first().waitFor(); await page.locator('tbody .animate-pulse').first().waitFor({ state: 'detached' }); };
  for (const [name, want] of [['Partial success', 'PARTIAL_SUCCESS'], ['Completed', 'COMPLETED'], ['Running', 'RUNNING'], ['Failed', 'FAILED']]) {
    await status.getByRole('button', { name, exact: true }).click(); await rowsAre(1); text = await body();
    check(`[list] ${name} shows only its own`, text.includes(`Cust ${want}`) && (text.match(/Cust /g) || []).length === 1, text);
  }
  await status.getByRole('button', { name: 'Draft & other' }).click(); await rowsAre(3); text = await body();
  check('[list] Draft & other shows drafts and the remaining statuses', /DRAFT/.test(text) && /PAYMENT_PENDING/.test(text) && /DATA_COUNT_READY/.test(text) && !/FAILED|RUNNING/.test(text), text);
  await page.reload(); await page.waitForLoadState('networkidle');
  check('[list] the filter survives a refresh', (await status.getByRole('button', { name: 'Draft & other' }).getAttribute('aria-pressed')) === 'true' && /DRAFT/.test(await body()));
  await open('/admin/migrations?q=10000004');
  await page.getByRole('button', { name: 'Search in Draft & other' }).click(); await rowsAre(1);
  check('[list] a search that only matches a draft leads to it', /Cust DRAFT/.test(await body()));
  await open('/admin/migrations?tab=active'); check('[list] an old Active link opens the default list', /Cust RUNNING/.test(await body()));
  await calls(); await open('/admin/migrations?attention=stuck');
  check('[list] an attention link is not narrowed by the default tab', (await calls()).filter((c) => c.path === '/admin/migrations').every((c) => c.q.attention === 'stuck' && !c.q.group));

  // ── Use cases ──
  await open('/admin/use-cases'); text = await body();
  check('[use cases] no pair names in the rows', /Case open/.test(text) && !/Alpha|Beta|Gamma/.test(text) && !/Alpha|Beta/.test(await page.locator('tbody').innerHTML()), text);
  check('[use cases] the count and actions stay', /2 pairs/.test(text) && /Not in any pair/.test(text) && /Add to pair/.test(text) && /Delete/.test(text));
  await shot(page, 'use-cases');
  await open('/admin/use-cases?pair=p1');
  const dec = page.getByLabel('Accountant decision', { exact: true });
  const options = await dec.locator('option').allInnerTexts();
  check('[use cases] the decision filter has To be handled and Handled', options.join('|') === 'Any decision|To be handled|Handled', options.join('|'));
  await dec.selectOption('Handled'); await page.waitForLoadState('networkidle'); await page.getByText('Case open').waitFor({ state: 'detached' }); text = await body();
  check('[use cases] Handled', /Case done/.test(text) && !/Case not applicable/.test(text));
  await dec.selectOption('ToBeHandled'); await page.getByText('Case done').waitFor({ state: 'detached' }); text = await body();
  check('[use cases] To be handled', /Case open/.test(text) && !/Case not applicable/.test(text));
  await open('/admin/use-cases?pair=p1');
  const row = (t) => page.getByLabel(`Decision for ${t}`), tech = (t) => page.getByLabel(`Tech status for ${t}`);
  const opts = async (t) => (await row(t).locator('option').allInnerTexts()).join('|');
  check('[use cases] the decision column offers To be handled and Handled', (await opts('Case open')) === 'To be handled|Handled', await opts('Case open'));
  check('[use cases] each row shows its own state', (await row('Case open').inputValue()) === 'ToBeHandled' && (await row('Case done').inputValue()) === 'Handled');
  check('[use cases] a Not applicable row still says so', (await row('Case not applicable').locator('option:checked').innerText()) === 'Not applicable');
  await shot(page, 'use-cases-pair');
  await open('/admin/use-cases?pair=p1&decision=NotApplicable');
  check('[use cases] an old filter link shows everything', (await dec.inputValue()) === '' && /Case open/.test(await body()) && /Case done/.test(await body()));

  const set = async (t, v, label) => { await row(t).selectOption(v); await page.getByRole('status').getByText(`Marked as ${label}`).waitFor(); await page.locator('[aria-busy="false"]').first().waitFor(); };
  await set('Case open', 'Handled', 'handled');
  check('[use cases] Handled is saved, and the tech status follows', (await row('Case open').inputValue()) === 'Handled' && (await tech('Case open').inputValue()) === 'Implemented');
  await set('Case open', 'ToBeHandled', 'to be handled');
  check('[use cases] and back to To be handled', (await row('Case open').inputValue()) === 'ToBeHandled' && (await tech('Case open').inputValue()) === 'NotImplemented');
  await set('Case not applicable', 'Handled', 'handled');
  check('[use cases] a Not applicable row can become Handled', (await row('Case not applicable').inputValue()) === 'Handled' && (await opts('Case not applicable')) === 'To be handled|Handled');

  // ── Audit & Logs ──
  await calls(); await open('/admin/audit'); text = await main();
  for (const gone of ['Total Migrations', 'Success Rate', 'Active Now', 'Avg Duration', 'Overall Migration Outcomes'])
    check(`[audit] no "${gone}"`, !text.toLowerCase().includes(gone.toLowerCase()));
  check('[audit] pair chart, log and activity stay', /Migrations by Pair/.test(text) && /Alpha|Xero to QBO/.test(text) && /Audit Log/.test(text) && /Live Activity/i.test(text), text);
  check('[audit] no longer asks for the summary', !(await calls()).some((c) => c.path.endsWith('/summary')));
  await shot(page, 'audit');

  check('no page errors', errors.length === 0, errors.join('; '));
  await browser.close(); console.log(bad ? `FAILED ${bad}` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
