# Service Usage Dashboard

A morning dashboard for the October 1–30, 2026 service usage snapshot. Filter by service and date range, check which service's error rate rose the most, and search the breakdown by service name.

## Run locally

Requires Node.js 22 or later. From the repository root, run:

```sh
npm start
```

Open [the dashboard](http://127.0.0.1:3000). There are zero packages to install. Set `PORT` to use a different port.

Run the tests with `npm test`.

## How it works

- `server.js` serves the page and `GET /api/usage`. Optional `service`, `from`, and `to` query parameters scope the response. Dates use inclusive `YYYY-MM-DD` bounds within the snapshot.
- `usage.js` cleans and aggregates the supplied JSON at startup. The browser uses those values to render the three metrics, trend, investigation priority, and breakdown.
- The three latest-day numbers are requests, weighted error rate, and USD cost. The latest day is the selected end date. The baseline uses up to seven preceding calendar days within the selected range. Requests and cost compare with daily averages. Error rate compares with total errors divided by total requests across the baseline days, expressed as a percentage-point change. Incomplete service-days are excluded from the baseline for their affected scope. Cost also requires all contributing cost values.
- Error rate watch highlights the largest service-level increase of at least 0.01 percentage points, with a minimum of three usable prior days. The breakdown sorts by error rate and supports a case-insensitive search by service name. P95 is shown per source row.

See [SUBMISSION.md](SUBMISSION.md) for the data decisions and verification.
