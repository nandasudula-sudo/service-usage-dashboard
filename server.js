import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildDashboard, cleanUsage } from './usage.js';

const dataset = cleanUsage(JSON.parse(readFileSync(new URL('./data/service-usage.json', import.meta.url), 'utf8')));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
].map(([path, [file, type]]) => [path, [readFileSync(new URL(`./public/${file}`, import.meta.url)), type]]));

function send(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
  response.end(body);
}

export function createApp() {
  return createServer((request, response) => {
    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return send(response, 405, JSON.stringify({ error: 'Use GET for this endpoint.' }));
    }
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/api/usage') {
      const service = url.searchParams.get('service')?.trim().toLowerCase() || undefined;
      if (service && !dataset.services.includes(service)) {
        return send(response, 400, JSON.stringify({ error: 'Unknown service.' }));
      }
      const from = url.searchParams.get('from') ?? dataset.days[0];
      const to = url.searchParams.get('to') ?? dataset.days.at(-1);
      if (!dataset.days.includes(from) || !dataset.days.includes(to) || from > to) {
        return send(response, 400, JSON.stringify({ error: 'Choose a valid date range within the dataset.' }));
      }
      return send(response, 200, JSON.stringify(buildDashboard(dataset, service, { from, to })));
    }
    const asset = assets.get(url.pathname);
    if (asset) return send(response, 200, ...asset);
    return send(response, 404, JSON.stringify({ error: 'Page not found.' }));
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, '127.0.0.1', function () {
    console.log(`Service Usage Dashboard is running at http://127.0.0.1:${this.address().port}`);
  });
}
