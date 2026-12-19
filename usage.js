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

export function buildDashboard(dataset, service, range = {}) {
  const { rows, services, days, quality } = dataset;
  const availableRange = { from: days[0], to: days.at(-1) };
  const from = range.from ?? availableRange.from;
  const to = range.to ?? availableRange.to;
  const scope = service ? [service] : services;
  const records = rows.filter(row => (!service || row.service === service) && row.date >= from && row.date <= to);
  const byDay = new Map();
  for (const row of records) {
    if (!byDay.has(row.date)) byDay.set(row.date, []);
    byDay.get(row.date).push(row);
  }
  const daily = days.filter(day => day >= from && day <= to).map(day => summarize(day, byDay.get(day) ?? [], scope));
  const latest = daily.at(-1) ?? null;
  const latestRows = (byDay.get(latest?.date) ?? []).map(row => ({
    ...row,
    errorRate: row.requests > 0 ? row.errors / row.requests : null,
  })).sort((a, b) => (b.errorRate ?? -1) - (a.errorRate ?? -1));
  const preceding = daily.slice(-8, -1);
  const watchlist = scope.flatMap(name => {
    const current = summarize(latest?.date, latestRows.filter(row => row.service === name), [name]);
    const reference = baseline(preceding.map(day =>
      summarize(day.date, (byDay.get(day.date) ?? []).filter(row => row.service === name), [name])));
    if (current.errorRate === null || reference.errorRate === null || reference.days < 3) return [];
    const change = current.errorRate - reference.errorRate;
    return [{ service: name, currentRate: current.errorRate, baselineRate: reference.errorRate, change, days: reference.days }];
  }).sort((a, b) => b.change - a.change);
  return {
    service: service ?? null,
    services,
    availableRange,
    latest,
    baseline: baseline(preceding),
    worsening: watchlist.find(item => item.change >= 0.0001) ?? null,
    comparedServices: watchlist.length,
    daily,
    latestRows,
    quality,
    missingServiceDays: daily.flatMap(day => day.missingServices.map(name => ({ date: day.date, service: name }))),
  };
}
