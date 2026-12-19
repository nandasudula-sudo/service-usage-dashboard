const byId = id => document.getElementById(id);
const filter = byId('service');
const status = byId('status');
const dashboard = byId('dashboard');
const retry = byId('retry');
const fromInput = byId('from');
const toInput = byId('to');
const apply = byId('apply');
const rangeError = byId('range-error');
const search = byId('service-search');
let currentDashboard;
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

function renderWatch({ worsening, comparedServices, latest }) {
  byId('focus-title').textContent = worsening?.service ?? (comparedServices ? 'No flagged increases' : 'More history needed');
  byId('focus-detail').textContent = worsening
    ? `${pct(worsening.currentRate)} on ${dayLabel(latest.date)} vs ${pct(worsening.baselineRate)} across ${worsening.days} prior reporting days. Up ${(worsening.change * 100).toFixed(2)} percentage points.`
    : comparedServices
      ? 'No comparable service rose by 0.01 percentage points or more.'
      : 'The comparison requires a reported rate on the latest day and at least three earlier reporting days in the selected range.';
}

function renderServices({ latest, latestRows }) {
  const query = search.value.trim().toLowerCase();
  const rows = latestRows.filter(row => row.service.includes(query));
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
    const cell = element('td', latestRows.length ? 'No services match your search.' : 'No service records for the latest day.');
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
    'Error rate watch compares each service with its own baseline. It shows the largest increase of at least 0.01 percentage points among services with three or more usable prior days.',
  ];
  for (const missing of data.missingServiceDays) {
    notes.push(`${dayLabel(missing.date)} is missing ${missing.service}. Trend values use available records, with missing coverage marked in the chart.`);
  }
  byId('quality-notes').replaceChildren(...notes.map(note => element('li', note)));
}

async function load() {
  const params = new URLSearchParams();
  if (filter.value) params.set('service', filter.value);
  if (fromInput.value) params.set('from', fromInput.value);
  if (toInput.value) params.set('to', toInput.value);
  if (fromInput.value && toInput.value && fromInput.value > toInput.value) {
    rangeError.textContent = 'The start date must be on or before the end date.';
    rangeError.hidden = false;
    return;
  }
  rangeError.hidden = true;
  const controls = [filter, fromInput, toInput, apply];
  controls.forEach(control => { control.disabled = true; });
  retry.hidden = true;
  dashboard.hidden = true;
  status.hidden = false;
  status.textContent = 'Loading dashboard…';
  try {
    const response = await fetch(`/api/usage?${params}`);
    if (!response.ok) throw new Error(`API returned ${response.status}`);
    const data = await response.json();
    if (filter.options.length === 1) {
      filter.append(...data.services.map(name => new Option(name, name)));
    }
    for (const input of [fromInput, toInput]) {
      input.min = data.availableRange.from;
      input.max = data.availableRange.to;
    }
    fromInput.value = data.daily[0].date;
    toInput.value = data.latest.date;
    currentDashboard = data;
    byId('date-range').textContent = `${dayLabel(data.daily[0].date)} – ${dayLabel(data.latest.date)}, ${data.latest.date.slice(0, 4)}`;
    renderMetrics(data.latest, data.baseline, data.daily);
    renderChart(data.daily);
    renderWatch(data);
    renderServices(data);
    renderNotes(data);
    dashboard.hidden = false;
    status.hidden = true;
  } catch {
    status.textContent = 'Unable to load service usage. Try again.';
    retry.hidden = false;
  } finally {
    const ready = filter.options.length > 1;
    controls.forEach(control => { control.disabled = !ready; });
  }
}

document.querySelector('.notes-link').addEventListener('click', () => { byId('quality').open = true; });
byId('filters').addEventListener('submit', event => {
  event.preventDefault();
  load();
});
filter.addEventListener('change', () => {
  if (byId('filters').reportValidity()) load();
});
search.addEventListener('input', () => renderServices(currentDashboard));
retry.addEventListener('click', load);
load();
