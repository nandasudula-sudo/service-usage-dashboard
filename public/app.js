const byId = id => document.getElementById(id);
const filter = byId('service');
const status = byId('status');
const dashboard = byId('dashboard');
const retry = byId('retry');
const count = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayLabel = date => calendar.format(new Date(date));
const pct = value => value === null ? '—' : `${(value * 100).toFixed(2)}%`;
const number = value => value === null ? '—' : count.format(value);
const money = value => value === null ? '—' : currency.format(value);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function change(current, reference, percentagePoints = false) {
  if (current === null || reference === null || (!percentagePoints && reference === 0)) return null;
  const amount = percentagePoints ? (current - reference) * 100 : (current / reference - 1) * 100;
  const rounded = Number(amount.toFixed(percentagePoints ? 2 : 1));
  if (rounded === 0) return 'Near baseline';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(percentagePoints ? 2 : 1)}${percentagePoints ? ' pp' : '%'} vs baseline`;
}

function card(label, value, context, attention = false) {
  const node = element('article', undefined, 'metric');
  node.append(
    element('h3', label, 'metric-label'),
    element('p', value, 'metric-value'),
    element('p', context ?? 'Comparison unavailable', attention ? 'metric-context attention' : 'metric-context'),
  );
  return node;
}

function renderMetrics(latest, baseline, daily) {
  byId('latest-title').textContent = `Latest day · ${dayLabel(latest.date)}`;
  const preceding = daily.slice(-8, -1);
  byId('comparison').textContent = preceding.length
    ? `Baseline: ${dayLabel(preceding[0].date)} – ${dayLabel(preceding.at(-1).date)} · complete days`
    : 'Baseline unavailable';
  const complete = !latest.missingServices.length;
  byId('metrics').replaceChildren(
    card('Requests', number(latest.requests), complete ? change(latest.requests, baseline.requests) : 'Incomplete coverage'),
    card('Error rate', pct(latest.errorRate), complete ? change(latest.errorRate, baseline.errorRate, true) : 'Incomplete coverage',
      complete && latest.errorRate !== null && baseline.errorRate !== null && latest.errorRate > baseline.errorRate),
    card('Cost (USD)', money(latest.cost), latest.costComplete ? change(latest.cost, baseline.cost) : 'Incomplete cost coverage'),
  );
  const note = byId('latest-coverage');
  note.hidden = complete;
  note.textContent = complete ? '' : `Missing latest-day data for ${latest.missingServices.join(', ')}.`;
}

function renderChart(daily) {
  const peakPercent = Math.max(0, ...daily.map(day => (day.errorRate ?? 0) * 100));
  const step = Math.max(0.1, Math.ceil(peakPercent / 0.3) / 10);
  const ceiling = step * 3;
  const axis = element('div', undefined, 'axis');
  axis.setAttribute('aria-hidden', 'true');
  axis.append(...[3, 2, 1, 0].map(tick => element('span', `${Number((tick * step).toFixed(1))}%`)));
  const bars = element('div', undefined, 'bars');
  const detail = byId('chart-detail');
  let selected;

  daily.forEach((day, index) => {
    const partial = day.missingServices.length > 0;
    const latest = index === daily.length - 1;
    const value = day.errorRate === null ? 'No error rate available' : `${pct(day.errorRate)} error rate`;
    const missing = partial ? ` · Missing ${day.missingServices.join(', ')}` : '';
    const description = `${dayLabel(day.date)} · ${value}${missing}`;
    const bar = element('button', undefined, `bar${partial ? ' partial' : ''}${latest ? ' latest' : ''}`);
    bar.type = 'button';
    bar.title = description;
    bar.setAttribute('aria-label', description);
    bar.setAttribute('aria-pressed', 'false');
    const fill = element('span');
    fill.style.height = `${(day.errorRate ?? 0) * 10000 / ceiling}%`;
    bar.append(fill);
    function selectDay() {
      selected?.setAttribute('aria-pressed', 'false');
      selected = bar;
      bar.setAttribute('aria-pressed', 'true');
      detail.textContent = description;
    }
    bar.addEventListener('click', selectDay);
    if (latest) selectDay();
    bars.append(bar);
  });

  byId('chart').replaceChildren(axis, bars);
  const labelIndices = [0, Math.floor((daily.length - 1) / 2), daily.length - 1];
  byId('chart-dates').replaceChildren(...[...new Set(labelIndices)].map(index => element('span', dayLabel(daily[index].date))));
}

function renderServices(latest, rows, selectedService) {
  const leading = rows.reduce((leader, row) => !leader || row.errors > leader.errors ? row : leader, null);
  byId('focus-title').textContent = leading?.errors ? leading.service : leading ? 'No errors recorded' : 'No data available';
  byId('focus-detail').textContent = leading?.errors
    ? selectedService
      ? `${number(leading.errors)} errors at a ${pct(leading.errorRate)} error rate on ${dayLabel(latest.date)}.`
      : `${number(leading.errors)} errors on ${dayLabel(latest.date)}, accounting for ${Math.round(leading.errors / latest.errors * 100)}% of recorded errors. Start here when investigating error volume.`
    : latest.requests === null ? 'No service data for the latest day.' : 'The available records show zero errors on the latest day.';
  byId('table-description').textContent = `${dayLabel(latest.date)} · Highest error rate first`;
  const tableRows = rows.map(row => {
    const tr = element('tr');
    for (const value of [row.service, number(row.requests), number(row.errors), pct(row.errorRate),
      row.p95_ms === null ? '—' : `${number(row.p95_ms)} ms`, money(row.cost_usd)]) {
      tr.append(element('td', value));
    }
    return tr;
  });
  if (!tableRows.length) {
    const cell = element('td', 'No service records for the latest day.');
    cell.colSpan = 6;
    const tr = element('tr');
    tr.append(cell);
    tableRows.push(tr);
  }
  byId('service-rows').replaceChildren(...tableRows);
}

function renderNotes(data) {
  const { duplicates, conflicts, missingLatency, excludedCosts } = data.quality;
  const notes = [
    `Dataset-wide counts: ${duplicates} duplicates removed, ${conflicts} conflicting rows excluded after normalizing service names, ${missingLatency} missing latency values, and ${excludedCosts} invalid costs excluded.`,
    'Error rates divide total errors by total requests. The baseline uses complete days in the preceding seven days. Cost also requires a valid cost for each included row.',
  ];
  for (const missing of data.missingServiceDays) {
    notes.push(`${dayLabel(missing.date)} is missing ${missing.service}. Trend values use available records, with missing coverage marked in the chart.`);
  }
  byId('quality-notes').replaceChildren(...notes.map(note => element('li', note)));
}

async function load(service) {
  filter.disabled = true;
  retry.hidden = true;
  dashboard.hidden = true;
  status.hidden = false;
  status.textContent = 'Loading dashboard…';
  try {
    const query = service ? `?${new URLSearchParams({ service })}` : '';
    const response = await fetch(`/api/usage${query}`);
    if (!response.ok) throw new Error(`API returned ${response.status}`);
    const data = await response.json();
    if (filter.options.length === 1) {
      filter.append(...data.services.map(name => new Option(name, name)));
    }
    byId('date-range').textContent = `${dayLabel(data.daily[0].date)} – ${dayLabel(data.latest.date)}, ${data.latest.date.slice(0, 4)}`;
    renderMetrics(data.latest, data.baseline, data.daily);
    renderChart(data.daily);
    renderServices(data.latest, data.latestRows, data.service);
    renderNotes(data);
    dashboard.hidden = false;
    status.hidden = true;
  } catch {
    status.textContent = 'Unable to load service usage. Try again.';
    retry.hidden = false;
  } finally {
    filter.disabled = filter.options.length === 1;
  }
}

document.querySelector('.notes-link').addEventListener('click', () => { byId('quality').open = true; });
filter.addEventListener('change', () => load(filter.value));
retry.addEventListener('click', () => load(filter.value));
load('');
