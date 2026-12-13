# ORDO monthly working-time Excel export PoC

**Decision: CONDITIONAL GO.** Use **XlsxFlow 1.2.1** (`@xlsxflow/core`) for the pilot. It generated valid XLSX files directly in a Cloudflare Worker for all four sizes. On Workers Free, the 1,000-employee report succeeded on all eight paced requests and failed on all 20 back-to-back requests. The pace in this test was a 1.3-second pause after each completed request. A production go decision requires testing the intended request rate and concurrency against the selected plan.

## Hosted Workers benchmark

A temporary Workers Free deployment read synthetic approved snapshots from a temporary D1 database. Each size covered four stores. The client completed each request before starting the next. The paced run excluded one warmup and recorded eight requests per size. CPU and invocation wall time came from Cloudflare's `wrangler tail --format json` events. Client wall time includes the request and complete body transfer. Percentiles use nearest rank, so p95 is the maximum of eight samples. D1 rows read came from the statement's `meta.rows_read`. The paced run used HKG for Worker ingress and the D1 primary. [Workers timing fields](https://developers.cloudflare.com/changelog/post/2025-04-09-workers-timing/), [D1 row metrics](https://developers.cloudflare.com/d1/platform/pricing/).

| Employees | Employee-store rows | XLSX bytes | D1 rows read | Workers CPU p50 / p95 (ms) | Worker wall p50 / p95 (ms) | Client wall p50 / p95 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 123 | 15,805 | 392 | 8 / 14 | 20 / 27 | 83.6 / 95.4 |
| 100 | 250 | 23,767 | 773 | 9 / 19 | 25 / 34 | 85.9 / 106.8 |
| 500 | 1,250 | 84,690 | 3,770 | 30 / 49 | 53 / 72 | 112.1 / 135.3 |
| 1,000 | 2,500 | 160,118 | 7,523 | 51 / 80 | 99 / 147 | 164.1 / 211.2 |

After selecting XlsxFlow as the default build, a deployed smoke test completed two more paced exports per size and returned HTTP 401 for an unauthenticated request. Files from both hosted paced runs passed independent reconciliation.

### Writer comparison

Each back-to-back run used five warmups and 20 measured requests per size. The table shows HTTP 200 counts. Failed responses were HTTP 503. Tail records available for failures reported `exceededCpu` at 10 ms. Some successful invocations exceeded 10 ms, so the successful timings do not establish sustained capacity on Free. Cloudflare documents CPU limits and rollover behavior. ExcelJS client ingress was KIX and the other clients reached HKG. [Cloudflare Worker limits](https://developers.cloudflare.com/workers/platform/limits/), [Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/).

| Writer | Minified Worker / gzip (KiB) | 50 | 100 | 500 | 1,000 |
| --- | ---: | ---: | ---: | ---: | ---: |
| ExcelJS 4.4.0 browser build | 961.39 / 279.61 | 20/20 | 20/20 | 9/20 | 0/20 |
| write-excel-file 4.1.13 single-thread build | 106.58 / 32.93 | 20/20 | 20/20 | 0/20 | 0/20 |
| XlsxFlow 1.2.1 | 72.75 / 26.54 | 20/20 | 20/20 | 20/20 | 0/20 |

XlsxFlow uses Web Streams and native ZIP compression. The exporter waits for the complete ZIP before returning it. The final bundle was **74,486 bytes minified** and **27,156 bytes gzipped**. The temporary deployment used the same D1 fixture and route for all writers. Cloudflare rejected setting a higher CPU limit on the Free plan, and the account plan was left unchanged. [XlsxFlow writer documentation](https://github.com/xlsxflow/xlsxflow#writing-an-excel-file).

[Hosted observations](excel-export-hosted.json) include status, D1 rows read, output size, client latency and trace timings where captured. Trace capture was complete for the paced XlsxFlow run and partial for the back-to-back runs. Cloudflare reported successful deletion of the temporary Worker and D1 database.

## Local workerd benchmark

A fresh Miniflare workerd process per size ran five warmups and 20 measured sequential requests on Apple M5 Ultra, macOS 27.2, Node 26.14.0 and workerd 1.20261208.1. CPU is the OS-measured workerd process user plus system time, which includes local D1, runtime overhead and GC. It can exceed client wall time across threads. RSS is the largest whole-process sample at approximately 5 ms intervals. V8 used heap is the largest of six inspector samples taken between requests in a separate observation phase. These are local measurements. Cloudflare's hosted isolate peak was unavailable.

| Employees | Local XLSX bytes | Local D1 rows read | Process CPU p50 / p95 (ms) | Client wall p50 / p95 (ms) | Observed V8 heap (MiB) | Peak process RSS (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 15,601 | 389 | 3.5 / 4.8 | 3.3 / 4.0 | 8.9 | 120.1 |
| 100 | 23,326 | 770 | 3.9 / 7.4 | 4.3 / 5.0 | 10.7 | 135.6 |
| 500 | 83,187 | 3,770 | 13.6 / 15.8 | 13.7 / 14.9 | 46.5 | 246.5 |
| 1,000 | 157,202 | 7,520 | 25.5 / 33.8 | 24.7 / 27.1 | 47.0 | 317.3 |

[Local observations](excel-export-benchmark.json) include individual samples and heap counters. The four [sample workbooks](../../excel-poc/samples) were downloaded from this local Worker.

## Report semantics and access

- `GET /reports/:month/:snapshotId/xlsx` requires a bearer principal with access to every store in the requested approved snapshot. `?store=<storeId>` requires a grant for that store and returns its worksheet and report details. The PoC stores SHA-256 bearer token digests and supports principal revocation. The seeded principals are for local test use.
- The route pins the snapshot ID and month. A single D1 query checks the principal, store scope and approval state in the same database view. Approved snapshot rows are immutable. Corrections can be published as a new snapshot ID.
- The workbook consolidates by employee ID. Store sheets show gross, meal and net time and identify the employee. Consolidated rows show store net time, overall gross, meal and net time, one employee-level contract reference, and the positive difference `max(0, net − reference)`. Store-scoped downloads omit contract references and differences.
- Snapshot inputs store integer minutes. The export sums the frozen inputs and writes numeric Excel day fractions formatted as `[h]:mm`. The synthetic snapshot producer accepts a replaceable reference strategy. Its default multiplies illustrative weekly minutes by four and persists the result and policy ID before approval. The workbook layout and reference policy are illustrative.
- Employee IDs, names, store names and policy metadata are written as text. Tests check that formula-like identifiers and names remain literal strings and the file has no formula cells, hyperlinks or external workbook links.

## Verification and reproduction

Five integration tests exercised the bundled Worker, D1 access and approval checks and the XLSX output. A separate Python verifier parsed the ZIP and XLSX XML and recomputed employee and store totals in SQLite from raw fixture facts. It checked elapsed formats, numeric minutes, Unicode strings, leading-zero identifiers, cross-store rows, and the single employee reference. All four local XlsxFlow workbooks opened and re-saved successfully in LibreOffice Calc 26.8.3.1, and the re-saved files passed the same verifier.

Quick Look rendered the Korean, French and English names in the 50-employee workbook. Its preview wrapped elapsed hours at 24. Calc's headless PDF preview displayed elapsed hours above 24 but omitted Hangul glyphs on this host. Calc's XLSX round-trip preserved both the elapsed durations and the original Hangul strings. Microsoft Excel was unavailable and still needs a native compatibility check.

Run from the repository root with Node, pnpm and Python 3.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm --filter @ordo-poc/excel benchmark
```

For a manual download, seed a fresh local database once per size and start Wrangler locally. The seed defaults to 50 employees and accepts 100, 500 or 1000 as an argument.

```sh
pnpm --filter @ordo-poc/excel seed 50
pnpm --filter @ordo-poc/excel dev
```

In a separate shell, use the synthetic full-access token. Use 43 `E` characters with `?store=busan` to exercise the single-store grant.

```sh
token=$(node -p '"A".repeat(43)')
curl --fail -H "Authorization: Bearer $token" \
  http://localhost:8787/reports/2026-11/synthetic-50/xlsx \
  -o ordo-2026-11-synthetic-50.xlsx
```

The comparison builds are available as `pnpm --filter @ordo-poc/excel build:exceljs` and `pnpm --filter @ordo-poc/excel build:write-excel-file`. For an approved hosted rerun, provision a disposable Worker and D1 and load the same fixtures with a fresh benchmark bearer. Set `REPORT_BENCHMARK_METRICS=1` to expose the query's row-read count on successful benchmark responses. Collect invocation traces with `wrangler tail --format json` before sending requests, and correlate each trace with a unique query parameter.
