# Architecture

## Product goal

Build a trader-facing news terminal that is optimized for speed, trust, and relevance.

The system should answer:

- What just happened?
- How important is it?
- Does it match my watchlists?
- Is there a scheduled release coming in the next 60, 15, or 5 minutes?

## Best build path

The most efficient way to build this yourself is:

1. TypeScript across the stack so your dashboard, API, and worker contracts share one schema
2. Event-driven ingestion so every source becomes a normalized event
3. Paid feeds for the fastest market-moving sources
4. Simple rules first, AI classification second

## Source recommendations

### 1. Newswire

Best option for a serious product:

- Benzinga News API or another exchange-adjacent premium wire for U.S. equities and catalysts

Why:

- faster and more credible than scraping headlines from random sites
- structured metadata for tickers, sectors, and event type

### 2. X account monitoring

Best option:

- X API with account-specific tracking rules or account timeline polling

Notes:

- official access exists through X's API platform
- account-focused monitoring is feasible; true lowest-latency access may require higher-tier access and careful engineering

### 3. Macro calendar

Best option:

- TradingEconomics as the machine-readable event source

Secondary option:

- Forex Factory weekly export feeds if you want parity with the calendar traders already watch

Important:

- Forex Factory exposes weekly export links on its calendar page, including JSON and XML feeds
- this repo now uses Forex Factory first for the MVP because it is simpler to access
- for a production-grade terminal, you may still want a second machine-readable macro source

### 4. Truth Social

Reality check:

- I did not find a clear public official developer API from Truth Social in the sources reviewed
- that means a watcher here is likely unofficial and more fragile than X

Practical approach:

- build this adapter as a separate optional collector
- assume polling/scraping may break
- design the system so one bad source cannot impact the rest of the pipeline

## Proposed topology

```mermaid
flowchart LR
  X["X collector"] --> Bus["Event bus / Redis stream"]
  TE["Macro calendar collector"] --> Bus
  FF["Forex Factory collector"] --> Bus
  TS["Truth Social collector"] --> Bus
  Wire["Newswire collector"] --> Bus
  Bus --> Normalize["Normalizer"]
  Normalize --> Rules["Rule engine"]
  Normalize --> Store["Postgres"]
  Rules --> Alerts["Alert dispatcher"]
  Store --> API["Fastify API"]
  API --> UI["Dashboard"]
  Normalize --> AI["Sentiment / impact classifier"]
  AI --> Store
```

## Event model

Every collector should emit the same envelope:

- `source`
- `sourceType`
- `occurredAt`
- `receivedAt`
- `title`
- `body`
- `symbols`
- `countries`
- `importance`
- `eventType`
- `raw`

This is what lets the dashboard and alerting engine stay source-agnostic.

## Alert engine

Start with deterministic rules:

- if source is X and author is on watchlist, alert
- if macro event importance is high and countdown is 60/15/5 minutes, alert
- if headline mentions watched symbol and source credibility is above threshold, alert

Then add AI scoring:

- sentiment: bullish, bearish, neutral, unclear
- impact: rates, dollar, index futures, oil, crypto, defense, China-sensitive, EV-sensitive
- confidence score

## Trump / Truth Social analysis

Do not ask the model to predict markets as if it has certainty.

Instead classify:

- tone
- policy theme
- target region or sector
- likely first-order market sensitivity

Example:

- tariff language -> watch USD/CNH, industrials, semis, exporters
- oil/geopolitics language -> watch crude, defense, risk-off flows

## Latency priorities

If you want this to be "quicker than anything else," focus on:

1. source choice
2. ingestion concurrency
3. rule evaluation speed
4. fast UI delivery

The dashboard itself is not the hard part. Feed quality and delivery speed are.

## MVP milestones

### Milestone 1

- single dashboard
- TradingEconomics calendar ingestion
- X watchlist ingestion
- local browser alerts
- event log and latency timestamps

Current repo status:

- X watcher is wired for official API polling by tracked usernames
- Forex Factory macro collector is wired for impact-filtered weekly calendar polling
- worker can post normalized events into the local API ingest endpoint

### Milestone 2

- premium newswire
- sentiment classification
- replay/testing harness
- user-defined alert rules

### Milestone 3

- mobile push
- order-entry integrations
- historical analytics on which alerts mattered
