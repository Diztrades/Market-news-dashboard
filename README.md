# Market News Bot

Low-latency market news and macro event alerting for traders.

This repo starts with the architecture needed for a serious news bot:

- `apps/api`: ingest-facing API and normalized event endpoints
- `apps/web`: dashboard UI for feed, countdowns, and alert state
- `apps/worker`: source collectors, normalization, rule evaluation, and sentiment hooks
- `packages/shared`: shared types and contracts

## What this bot should do

- Ingest breaking market news from credible, fast sources
- Track specific X accounts and turn posts into alerts
- Track macro events and show countdown timers before release time
- Detect Truth Social posts from high-impact accounts such as Donald Trump
- Run lightweight sentiment and market-impact classification on selected posts
- Push browser, desktop, or webhook alerts when rules match

## Recommended source strategy

- Use official or paid feeds first for anything latency-sensitive
- Use Forex Factory only as a presentation/check layer, not your system of record
- Treat Truth Social as an unofficial integration unless their platform offers you a formal feed

## Sources researched

- [X API overview](https://docs.x.com/x-api)
- [TradingEconomics API docs](https://docs.tradingeconomics.com/index.html)
- [Forex Factory calendar page](https://www.forexfactory.com/calendar/)
- [Benzinga API product suite](https://www.benzinga.com/apis/data/)

## MVP recommendation

Phase 1:

- X account monitor
- Macro calendar countdowns
- Browser alerts + dashboard
- Manual watchlists and keyword routing

Phase 2:

- Paid low-latency newswire
- Truth Social watcher
- Sentiment and impact model
- Multi-channel delivery to desktop, Telegram, Discord, SMS, or webhook

## Local development

1. Install `pnpm`
2. Install dependencies after choosing your runtime stack
3. Copy `.env.example` to `.env`
4. Start the API, worker, and web app in separate terminals

### Required keys for the first live integrations

- `X_BEARER_TOKEN`: for tracked X account polling
- `FINNHUB_API_KEY`: for market watch quotes

### First run

1. `cp .env.example .env`
2. Add your `X_BEARER_TOKEN`
3. Add your `FINNHUB_API_KEY`
4. Review the Forex Factory settings if you want different currencies or impact levels
5. `pnpm install`
6. `pnpm dev:api`
7. In a second terminal: `pnpm dev:worker`
8. In a third terminal: `pnpm dev:web`

## Why this architecture

The fastest systems separate collection from display. If every source writes normalized events into one stream, you can:

- add new sources without rebuilding the dashboard
- run rule evaluation once across all feeds
- measure source latency independently
- keep a clean audit trail of what arrived and when
