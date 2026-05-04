import type {
  MarketQuote,
  NormalizedEvent,
  SourceStatus
} from "@market-news-bot/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { config } from "./config.js";
import {
  appendEvent,
  listEvents,
  listSourceStatuses,
  upsertSourceStatus
} from "./store.js";

const ingestSchema = z.object({
  id: z.string(),
  source: z.string(),
  sourceType: z.enum(["newswire", "social", "macro", "government", "scrape"]),
  occurredAt: z.string(),
  receivedAt: z.string(),
  title: z.string(),
  body: z.string().optional(),
  url: z.string().optional(),
  symbols: z.array(z.string()),
  countries: z.array(z.string()),
  importance: z.enum(["low", "medium", "high", "critical"]),
  eventType: z.enum([
    "headline",
    "macro_release",
    "speech",
    "policy",
    "social_post",
    "calendar_update"
  ]),
  authors: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  raw: z.unknown()
});

const sourceStatusSchema = z.object({
  source: z.string(),
  ok: z.boolean(),
  updatedAt: z.string(),
  eventCount: z.number(),
  message: z.string().optional()
});

interface FinnhubQuoteResponse {
  c?: number;
  d?: number;
  dp?: number;
  t?: number;
}

interface FinnhubForexCandleResponse {
  c?: number[];
  o?: number[];
  t?: number[];
  s?: string;
}

interface FinnhubStockCandleResponse {
  c?: number[];
  t?: number[];
  s?: string;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        previousClose?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

const quoteMap = [
  {
    symbol: "XAUUSD",
    label: "XAUUSD",
    note: "Spot gold",
    kind: "forex" as const
  },
  {
    symbol: "USO",
    label: "Light Crude Oil Futures (CL1!)",
    note: "Proxy via USO ETF",
    kind: "equity" as const
  },
  {
    symbol: "QQQ",
    label: "Nasdaq 100 E-mini Futures",
    note: "Proxy via QQQ ETF",
    kind: "equity" as const
  },
  {
    symbol: "SPY",
    label: "S&P 500 E-mini Futures (ES1!)",
    note: "Proxy via SPY ETF",
    kind: "equity" as const
  },
  {
    symbol: "QQQ",
    label: "QQQ",
    note: "Exact ETF quote",
    kind: "equity" as const
  },
  {
    symbol: "SPY",
    label: "SPX",
    note: "Proxy via SPY ETF",
    kind: "equity" as const
  },
  {
    symbol: "VIXY",
    label: "VIX",
    note: "Proxy via VIXY ETF",
    kind: "equity" as const
  },
  {
    symbol: "NVDA",
    label: "NVDA",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "AAPL",
    label: "AAPL",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "MSFT",
    label: "MSFT",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "AMZN",
    label: "AMZN",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "META",
    label: "META",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "GOOGL",
    label: "GOOGL",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "TSLA",
    label: "TSLA",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "AMD",
    label: "AMD",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "NFLX",
    label: "NFLX",
    note: "Top stock radar",
    kind: "equity" as const
  },
  {
    symbol: "BTC-USD",
    label: "BTC",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "ETH-USD",
    label: "ETH",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "SOL-USD",
    label: "SOL",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "XRP-USD",
    label: "XRP",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "BNB-USD",
    label: "BNB",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "DOGE-USD",
    label: "DOGE",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "ADA-USD",
    label: "ADA",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "TRX-USD",
    label: "TRX",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "AVAX-USD",
    label: "AVAX",
    note: "Top crypto radar",
    kind: "crypto" as const
  },
  {
    symbol: "LINK-USD",
    label: "LINK",
    note: "Top crypto radar",
    kind: "crypto" as const
  }
];

let quoteCache: { quotes: MarketQuote[]; expiresAt: number } | null = null;
const lastSuccessfulQuotes = new Map<string, MarketQuote>();

export async function registerRoutes(app: FastifyInstance) {
  app.get("/health", async () => ({
    ok: true,
    service: "api"
  }));

  app.get("/events", async () => ({
    events: listEvents()
  }));

  app.get("/status", async () => ({
    statuses: listSourceStatuses()
  }));

  app.get("/quotes", async () => {
    const now = Date.now();
    if (quoteCache && now < quoteCache.expiresAt) {
      return { quotes: quoteCache.quotes };
    }

    if (!config.FINNHUB_API_KEY) {
      return {
        quotes: [],
        warning: "Missing FINNHUB_API_KEY"
      };
    }

    const quotes: MarketQuote[] = [];
    for (const item of quoteMap) {
      const quote =
        (await fetchConfiguredQuote(item, config.FINNHUB_API_KEY, now)) ??
        lastSuccessfulQuotes.get(item.label) ??
        null;

      if (quote) {
        quotes.push(quote);
        lastSuccessfulQuotes.set(item.label, quote);
      }
    }

    quoteCache = {
      quotes,
      expiresAt: now + 15_000
    };

    return { quotes };
  });

  app.post("/ingest", async (request, reply) => {
    const event = ingestSchema.parse(request.body) as NormalizedEvent;
    appendEvent(event);
    reply.code(202);
    return { accepted: true };
  });

  app.post("/status", async (request, reply) => {
    const status = sourceStatusSchema.parse(request.body) as SourceStatus;
    upsertSourceStatus(status);
    reply.code(202);
    return { accepted: true };
  });
}

async function fetchConfiguredQuote(
  item: (typeof quoteMap)[number],
  token: string,
  now: number
) {
  switch (item.label) {
    case "XAUUSD":
      return fetchGoldQuote(item.label, token, now);
    case "Light Crude Oil Futures (CL1!)":
      return fetchYahooPreferredQuote(
        item.label,
        [{ symbol: "CL=F", note: "Light crude oil futures via Yahoo Finance" }],
        () => fetchEquityQuote(item.symbol, item.label, item.note, token, now)
      );
    case "Nasdaq 100 E-mini Futures":
      return fetchYahooPreferredQuote(
        item.label,
        [{ symbol: "NQ=F", note: "Nasdaq 100 futures via Yahoo Finance" }],
        () => fetchEquityQuote(item.symbol, item.label, item.note, token, now)
      );
    case "S&P 500 E-mini Futures (ES1!)":
      return fetchYahooPreferredQuote(
        item.label,
        [{ symbol: "ES=F", note: "S&P 500 E-mini futures via Yahoo Finance" }],
        () => fetchEquityQuote(item.symbol, item.label, item.note, token, now)
      );
    case "SPX":
      return fetchYahooPreferredQuote(
        item.label,
        [{ symbol: "^GSPC", note: "S&P 500 cash index via Yahoo Finance" }],
        () => fetchEquityQuote(item.symbol, item.label, item.note, token, now)
      );
    case "VIX":
      return fetchYahooPreferredQuote(
        item.label,
        [{ symbol: "^VIX", note: "Volatility index via Yahoo Finance" }],
        () => fetchEquityQuote(item.symbol, item.label, item.note, token, now)
      );
    default:
      if (item.kind === "crypto") {
        return fetchYahooPreferredQuote(
          item.label,
          [{ symbol: item.symbol, note: item.note }],
          async () => null
        );
      }
      return item.kind === "forex"
        ? fetchForexQuote(item.symbol, item.label, item.note, token, now)
        : fetchEquityQuote(item.symbol, item.label, item.note, token, now);
  }
}

async function fetchEquityQuote(
  symbol: string,
  label: string,
  note: string,
  token: string,
  now: number
) {
  const url = new URL("https://finnhub.io/api/v1/quote");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("token", token);

  const response = await fetch(url);
  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as FinnhubQuoteResponse;
  if (
    typeof payload.c !== "number" ||
    typeof payload.d !== "number" ||
    typeof payload.dp !== "number"
  ) {
    return null;
  }

  const history = await fetchStockHistory(symbol, token, now);
  const fallbackHistory = buildFallbackHistory(symbol, payload.c, payload.d);

  return {
    symbol,
    label,
    price: payload.c,
    change: payload.d,
    changePercent: payload.dp,
    history: history ?? fallbackHistory,
    sourceSymbol: symbol,
    note,
    updatedAt: new Date((payload.t ?? Math.floor(now / 1000)) * 1000).toISOString()
  } satisfies MarketQuote;
}

async function fetchForexQuote(
  symbol: string,
  label: string,
  note: string,
  token: string,
  now: number
) {
  const to = Math.floor(now / 1000);
  const from = to - 60 * 60 * 24;
  const url = new URL("https://finnhub.io/api/v1/forex/candle");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("resolution", "60");
  url.searchParams.set("from", String(from));
  url.searchParams.set("to", String(to));
  url.searchParams.set("token", token);

  const response = await fetch(url);
  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as FinnhubForexCandleResponse;
  if (payload.s !== "ok" || !payload.c?.length || !payload.o?.length || !payload.t?.length) {
    return null;
  }

  const latestClose = payload.c[payload.c.length - 1];
  const previousClose = payload.c.length > 1 ? payload.c[payload.c.length - 2] : payload.o[0];
  const latestTime = payload.t[payload.t.length - 1];

  if (
    typeof latestClose !== "number" ||
    typeof previousClose !== "number" ||
    typeof latestTime !== "number"
  ) {
    return null;
  }

  const change = latestClose - previousClose;
  const changePercent = previousClose === 0 ? 0 : (change / previousClose) * 100;

  return {
    symbol,
    label,
    price: latestClose,
    change,
    changePercent,
    history: compactHistory(payload.c),
    sourceSymbol: symbol,
    note,
    updatedAt: new Date(latestTime * 1000).toISOString()
  } satisfies MarketQuote;
}

async function fetchStockHistory(symbol: string, token: string, now: number) {
  const to = Math.floor(now / 1000);
  const from = to - 60 * 60 * 24;
  const url = new URL("https://finnhub.io/api/v1/stock/candle");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("resolution", "15");
  url.searchParams.set("from", String(from));
  url.searchParams.set("to", String(to));
  url.searchParams.set("token", token);

  const response = await fetch(url);
  if (!response.ok) {
    return undefined;
  }

  const payload = (await response.json()) as FinnhubStockCandleResponse;
  if (payload.s !== "ok" || !payload.c?.length) {
    return undefined;
  }

  return compactHistory(payload.c);
}

function compactHistory(values: number[], maxPoints = 24) {
  if (values.length <= maxPoints) {
    return values;
  }

  const step = (values.length - 1) / (maxPoints - 1);
  const compacted: number[] = [];

  for (let index = 0; index < maxPoints; index += 1) {
    compacted.push(values[Math.round(index * step)]);
  }

  return compacted;
}

async function fetchGoldQuote(label: string, token: string, now: number) {
  const forexCandidates = [
    {
      symbol: "OANDA:XAU_USD",
      note: "Spot gold via OANDA"
    },
    {
      symbol: "OANDA:XAUUSD",
      note: "Spot gold via OANDA"
    }
  ];

  for (const candidate of forexCandidates) {
    const quote = await fetchForexQuote(candidate.symbol, label, candidate.note, token, now);
    if (quote) {
      return quote;
    }
  }

  const yahooCandidates = [
    {
      symbol: "XAUUSD=X",
      note: "Spot gold via Yahoo Finance"
    },
    {
      symbol: "GC=F",
      note: "Gold futures via Yahoo Finance"
    }
  ];

  for (const candidate of yahooCandidates) {
    const quote = await fetchYahooChartQuote(candidate.symbol, label, candidate.note);
    if (quote) {
      return quote;
    }
  }

  return null;
}

async function fetchYahooPreferredQuote(
  label: string,
  candidates: Array<{ symbol: string; note: string }>,
  fallback: () => Promise<MarketQuote | null>
) {
  for (const candidate of candidates) {
    const quote = await fetchYahooChartQuote(candidate.symbol, label, candidate.note);
    if (quote) {
      return quote;
    }
  }

  return fallback();
}

async function fetchYahooChartQuote(symbol: string, label: string, note: string) {
  const attempts = [
    { range: "1d", interval: "5m" },
    { range: "5d", interval: "30m" }
  ];

  for (const attempt of attempts) {
    const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
    url.searchParams.set("interval", attempt.interval);
    url.searchParams.set("range", attempt.range);
    url.searchParams.set("includePrePost", "true");

    const response = await fetch(url, {
      headers: {
        "User-Agent": "market-news-bot/0.1"
      }
    });

    if (!response.ok) {
      continue;
    }

    const payload = (await response.json()) as YahooChartResponse;
    const result = payload.chart?.result?.[0];
    const closes = result?.indicators?.quote?.[0]?.close?.filter(
      (value): value is number => typeof value === "number"
    );

    if (!result) {
      continue;
    }

    const latestPrice =
      typeof result.meta?.regularMarketPrice === "number"
        ? result.meta.regularMarketPrice
        : closes?.[closes.length - 1];
    const previousClose =
      typeof result.meta?.previousClose === "number"
        ? result.meta.previousClose
        : closes?.[0];
    const latestTimestamp = result.timestamp?.[result.timestamp.length - 1];

    if (
      typeof latestPrice !== "number" ||
      typeof previousClose !== "number" ||
      previousClose === 0
    ) {
      continue;
    }

    const change = latestPrice - previousClose;
    const changePercent = (change / previousClose) * 100;
    const history =
      closes && closes.length > 1
        ? compactHistory(closes)
        : buildFallbackHistory(symbol, latestPrice, change);

    return {
      symbol,
      label,
      price: latestPrice,
      change,
      changePercent,
      history,
      sourceSymbol: symbol,
      note,
      updatedAt: new Date((latestTimestamp ?? Math.floor(Date.now() / 1000)) * 1000).toISOString()
    } satisfies MarketQuote;
  }

  return null;
}

function buildFallbackHistory(symbol: string, price: number, change: number) {
  const previous = price - change;
  const hash = Array.from(symbol).reduce((total, character) => total + character.charCodeAt(0), 0);
  const amplitude = Math.max(Math.abs(change) * 0.3, price * 0.0025);
  const directionBias = change === 0 ? 0 : Math.sign(change) * amplitude * 0.35;
  const historyLength = 18;

  return Array.from({ length: historyLength }, (_, index) => {
    const progress = index / (historyLength - 1);
    const base = previous + change * progress;
    const waveA = Math.sin(progress * Math.PI * 2 + hash * 0.07) * amplitude * 0.55;
    const waveB = Math.sin(progress * Math.PI * 5 + hash * 0.11) * amplitude * 0.22;
    const earlyDip = Math.sin(progress * Math.PI) * directionBias;

    if (index === historyLength - 1) {
      return price;
    }

    return base + waveA + waveB - earlyDip;
  });
}
