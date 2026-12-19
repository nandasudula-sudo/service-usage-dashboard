# Service Usage Dashboard

A morning dashboard for the October 1–30, 2026 service usage snapshot. Open it to compare the latest day with the prior week, find the service contributing the most errors, and inspect individual services.

## Run locally

Requires Node.js 22 or later. From the repository root, run:

```sh
npm start
```

Open [the dashboard](http://127.0.0.1:3000). There are zero packages to install. Set `PORT` to use a different port.

Run the tests with `npm test`.

## How it works

- `server.js` serves the page and `GET /api/usage`. Add `?service=search` to scope the API response. The payload includes daily summaries, latest-day service rows, baseline values, and data coverage.
- `usage.js` cleans and aggregates the supplied JSON at startup. The browser uses those values to render the three metrics, trend, investigation priority, and breakdown.
- The three latest-day numbers are requests, weighted error rate, and USD cost. The baseline uses the preceding seven calendar days. Requests and cost compare with daily averages. Error rate compares with total errors divided by total requests across the baseline days, expressed as a percentage-point change. Incomplete service-days are excluded from the baseline for their affected scope. Cost also requires all contributing cost values.
- The investigation panel highlights the service with the most recorded errors. The breakdown sorts services by error rate so a low-volume service with a high failure rate is still visible. P95 is shown per source row.

See [SUBMISSION.md](SUBMISSION.md) for the data decisions and verification.
