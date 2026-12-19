export function cleanUsage(raw) {
  const unique = new Map();
  const quality = { duplicates: 0, conflicts: 0, normalizedNames: 0, missingLatency: 0, excludedCosts: 0 };

  for (const record of raw) {
    const row = { ...record, service: record.service.trim().toLowerCase() };
    if (row.service !== record.service) quality.normalizedNames++;

    const key = [row.date, row.service, row.region].join('/');
    const existing = unique.get(key);
    if (existing) {
      const metrics = ['requests', 'errors', 'p95_ms', 'cost_usd'];
      if (metrics.every(metric => existing[metric] === row[metric])) quality.duplicates++;
      else quality.conflicts++;
      continue;
    }
    unique.set(key, row);
  }

  const rows = [...unique.values()];
  for (const row of rows) {
    if (!Number.isFinite(row.p95_ms) || row.p95_ms < 0) {
      row.p95_ms = null;
      quality.missingLatency++;
    }
    if (!Number.isFinite(row.cost_usd) || row.cost_usd < 0) {
      row.cost_usd = null;
      quality.excludedCosts++;
    }
  }
  const services = [...new Set(rows.map(row => row.service))].sort();
  const dates = rows.map(row => row.date).sort();
  const days = [];
  for (const date = new Date(dates[0]); date <= new Date(dates.at(-1)); date.setUTCDate(date.getUTCDate() + 1)) {
    days.push(date.toISOString().slice(0, 10));
  }
  return { rows, services, days, quality };
}

function summarize(date, rows, services) {
  const totals = { requests: 0, errors: 0, costCents: 0, costRows: 0 };
  const present = new Set();
  for (const row of rows) {
    present.add(row.service);
    totals.requests += row.requests;
    totals.errors += row.errors;
    if (row.cost_usd !== null) {
      totals.costCents += Math.round(row.cost_usd * 100);
      totals.costRows++;
    }
  }
  return {
    date,
    requests: rows.length ? totals.requests : null,
    errors: rows.length ? totals.errors : null,
    errorRate: totals.requests > 0 ? totals.errors / totals.requests : null,
    cost: totals.costRows ? totals.costCents / 100 : null,
    costComplete: totals.costRows === rows.length && present.size === services.length,
    missingServices: services.filter(service => !present.has(service)),
  };
}

function baseline(daily) {
  const complete = daily.filter(day => !day.missingServices.length);
  const costDays = complete.filter(day => day.costComplete);
  const requests = complete.reduce((total, day) => total + day.requests, 0);
  const errors = complete.reduce((total, day) => total + day.errors, 0);
  return {
    requests: complete.length ? requests / complete.length : null,
    errorRate: requests > 0 ? errors / requests : null,
    cost: costDays.length ? costDays.reduce((total, day) => total + day.cost, 0) / costDays.length : null,
    days: complete.length,
    costDays: costDays.length,
  };
}

export function buildDashboard(dataset, service) {
  const { rows, services, days, quality } = dataset;
  const scope = service ? [service] : services;
  const records = service ? rows.filter(row => row.service === service) : rows;
  const byDay = new Map();
  for (const row of records) {
    if (!byDay.has(row.date)) byDay.set(row.date, []);
    byDay.get(row.date).push(row);
  }
  const daily = days.map(day => summarize(day, byDay.get(day) ?? [], scope));
  const latest = daily.at(-1) ?? null;
  const latestRows = (byDay.get(latest?.date) ?? []).map(row => ({
    ...row,
    errorRate: row.requests > 0 ? row.errors / row.requests : null,
  })).sort((a, b) => (b.errorRate ?? -1) - (a.errorRate ?? -1));
  return {
    service: service ?? null,
    services,
    latest,
    baseline: baseline(daily.slice(-8, -1)),
    daily,
    latestRows,
    quality,
    missingServiceDays: daily.flatMap(day => day.missingServices.map(name => ({ date: day.date, service: name }))),
  };
}
