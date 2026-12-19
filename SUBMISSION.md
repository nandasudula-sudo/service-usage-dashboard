# Submission notes

## Does it run?

Yes. Run `npm start` from the repository root with Node.js 22 or later and open [the dashboard](http://127.0.0.1:3000).

## Can we follow it?

The original JSON is in `data/`. Cleanup and calculations are in `usage.js`. The API and page use the same cleaned snapshot.

- Removed an identical `payments-api` row on October 12.
- Normalized service names before checking uniqueness by date, service, and region. On October 19 this exposed two rows under `payments-api` with different values. Kept the first, already lowercase row and excluded the conflicting row.
- Left the missing October 19 `web-gateway` observation as a gap in its filtered chart. The all-services chart marks that day's aggregate as partial. Incomplete days are excluded when computing a reference baseline.
- Excluded the negative October 9 `search` cost while retaining its request and error counts. Kept two missing P95 values as unavailable.

## Did you check your own work?

`npm test` checks cleanup against the supplied fixture and exercises the page and API over HTTP. It covers the missing gateway observation, the latest totals, service and date filters, invalid ranges, and the worsening-service callout. It also checks that a missing cost only affects the cost baseline and that short ranges suppress the callout.

The October 30 snapshot reports 1,693,167 requests, a 0.76% error rate, and $638.99 in cost. Search contributed 9,911 of 12,884 recorded errors.

## What would you do differently?

I would import a service inventory with stable IDs and expected reporting coverage. It would help resolve ambiguous names and identify missing observations even when an entire service or date is absent from the export.
