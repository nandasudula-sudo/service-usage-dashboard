import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildDashboard, cleanUsage } from '../usage.js';
import { createApp } from '../server.js';

test('cleans the supplied snapshot and leaves gaps in affected metrics', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/service-usage.json', import.meta.url), 'utf8'));
  const dataset = cleanUsage(raw);
  assert.equal(dataset.rows.length, 239);
  assert.equal(dataset.services.length, 8);
  assert.equal(dataset.days.length, 30);
  assert.deepEqual(dataset.quality, { duplicates: 1, conflicts: 1, normalizedNames: 1, missingLatency: 2, excludedCosts: 1 });
  const payments = dataset.rows.find(row => row.service === 'payments-api' && row.date === '2026-10-19');
  assert.equal(payments.requests, 95398);

  const gateway = buildDashboard(dataset, 'web-gateway').daily.find(day => day.date === '2026-10-19');
  assert.deepEqual(gateway.missingServices, ['web-gateway']);
  assert.equal(gateway.errorRate, null);
  const search = buildDashboard(dataset, 'search').daily.find(day => day.date === '2026-10-09');
  assert.equal(search.cost, null);
  assert.equal(search.costComplete, false);
  assert.equal(search.errorRate, 1695 / 273809);
});

test('serves the dashboard, aggregates latest metrics, and scopes the API filter', async t => {
  const app = createApp().listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => app.close(error => error ? reject(error) : resolve())));
  await once(app, 'listening');
  const origin = `http://127.0.0.1:${app.address().port}`;
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Service usage/);

  const all = await (await fetch(`${origin}/api/usage`)).json();
  assert.equal(all.latest.requests, 1693167);
  assert.equal(all.latest.errorRate, 12884 / 1693167);
  assert.equal(all.latest.cost, 638.99);
  assert.equal(all.baseline.days, 7);

  const filtered = await (await fetch(`${origin}/api/usage?service=Search`)).json();
  assert.equal(filtered.service, 'search');
  assert.equal(filtered.latest.errorRate, 9911 / 276439);
  assert.deepEqual(filtered.latestRows.map(row => row.service), ['search']);
  assert.equal(all.worsening.service, 'search');
  assert.ok(all.worsening.currentRate > all.worsening.baselineRate);
  const ranged = await (await fetch(`${origin}/api/usage?from=2026-10-16&to=2026-10-20`)).json();
  assert.equal(ranged.daily.length, 5);
  assert.equal(ranged.latest.date, '2026-10-20');
  assert.equal(ranged.baseline.days, 3);
  const reversed = await fetch(`${origin}/api/usage?from=2026-10-20&to=2026-10-16`);
  assert.equal(reversed.status, 400);
  const unknown = await fetch(`${origin}/api/usage?service=unknown`);
  assert.equal(unknown.status, 400);
  assert.deepEqual(await unknown.json(), { error: 'Unknown service.' });
});

test('date ranges respect coverage and prevent a comparison when history is too short', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/service-usage.json', import.meta.url), 'utf8'));
  const dataset = cleanUsage(raw);
  const dashboard = buildDashboard(dataset, 'search', { from: '2026-10-08', to: '2026-10-10' });
  assert.equal(dashboard.baseline.days, 2);
  assert.equal(dashboard.baseline.costDays, 1);
  assert.equal(dashboard.baseline.cost, dashboard.daily[0].cost);
  assert.equal(dashboard.baseline.errorRate,
    (dashboard.daily[0].errors + dashboard.daily[1].errors) /
    (dashboard.daily[0].requests + dashboard.daily[1].requests));
  assert.equal(dashboard.worsening, null);
  assert.equal(dashboard.comparedServices, 0);
});
