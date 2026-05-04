import { useEffect, useRef, useState } from "react";

import type {
  MarketQuote,
  NormalizedEvent,
  SourceStatus
} from "@market-news-bot/shared";

const EVENTS_API_URL = "http://localhost:4000/events";
const QUOTES_API_URL = "http://localhost:4000/quotes";
const STATUS_API_URL = "http://localhost:4000/status";
const TOP_STOCK_SYMBOLS = [
  "NVDA",
  "AAPL",
  "MSFT",
  "AMZN",
  "META",
  "GOOGL",
  "TSLA",
  "AMD",
  "NFLX"
];
const TOP_CRYPTO_SYMBOLS = [
  "BTC",
  "ETH",
  "SOL",
  "XRP",
  "BNB",
  "DOGE",
  "ADA",
  "TRX",
  "AVAX",
  "LINK"
];
const CORE_MARKET_LABELS = new Set([
  "XAUUSD",
  "Light Crude Oil Futures (CL1!)",
  "Nasdaq 100 E-mini Futures",
  "S&P 500 E-mini Futures (ES1!)",
  "QQQ",
  "SPX",
  "VIX"
]);
const CORE_MARKET_ORDER = [
  "XAUUSD",
  "Light Crude Oil Futures (CL1!)",
  "Nasdaq 100 E-mini Futures",
  "S&P 500 E-mini Futures (ES1!)",
  "QQQ",
  "SPX",
  "VIX"
] as const;
const CORE_MARKET_CONFIG: Record<
  string,
  { symbols: string[]; countries?: string[]; keywords: string[] }
> = {
  XAUUSD: {
    symbols: ["XAUUSD", "GLD", "GC", "DXY"],
    keywords: ["gold", "bullion", "fed", "inflation", "yield", "treasury"]
  },
  "Light Crude Oil Futures (CL1!)": {
    symbols: ["CL", "USO", "WTI", "BRENT"],
    countries: ["US", "IR", "SA"],
    keywords: ["oil", "crude", "opec", "refinery", "supply", "iran", "hormuz"]
  },
  "Nasdaq 100 E-mini Futures": {
    symbols: ["NQ", "QQQ", "NDX", "NVDA", "AAPL", "MSFT", "AMD"],
    keywords: ["tech", "ai", "chip", "earnings", "guidance", "semiconductor"]
  },
  "S&P 500 E-mini Futures (ES1!)": {
    symbols: ["ES", "SPY", "SPX", "VIX"],
    keywords: ["fed", "cpi", "jobs", "futures", "risk", "treasury"]
  },
  QQQ: {
    symbols: ["QQQ", "NQ", "NVDA", "AAPL", "MSFT", "AMD"],
    keywords: ["tech", "ai", "earnings", "semiconductor", "guidance"]
  },
  SPX: {
    symbols: ["SPX", "SPY", "ES", "VIX"],
    keywords: ["broad market", "fed", "cpi", "jobs", "risk", "yield"]
  },
  VIX: {
    symbols: ["VIX", "VIXY", "SPX", "SPY", "ES"],
    keywords: ["volatility", "risk", "panic", "hedge", "selloff", "uncertainty"]
  }
};
const SOURCE_STACKS = [
  {
    title: "FRED",
    href: "https://fred.stlouisfed.org/",
    description: "Free macro, rates, inflation, yields, credit, and fixed-income context."
  },
  {
    title: "Investing.com",
    href: "https://www.investing.com/economic-calendar/",
    description: "Economic calendar cross-checks and broad market context."
  },
  {
    title: "Koyfin / Finviz",
    href: "https://finviz.com/",
    description: "Screening, comps, sector checks, and fast market cross-checks."
  },
  {
    title: "SEC EDGAR",
    href: "https://www.sec.gov/edgar/search/",
    description: "Primary-source filings, 10-K, 10-Q, and company disclosures."
  },
  {
    title: "CME / ICE",
    href: "https://www.cmegroup.com/markets.html",
    description: "Contract specs, expiries, margin details, and official futures terms."
  },
  {
    title: "Treasury / Fed",
    href: "https://www.federalreserve.gov/feeds/feeds.htm",
    description: "Policy releases, data feeds, auctions, and primary-source macro details."
  }
] as const;

interface EventsResponse {
  events: NormalizedEvent[];
}

interface QuotesResponse {
  quotes: MarketQuote[];
}

interface StatusResponse {
  statuses: SourceStatus[];
}

interface GroupedEvent {
  primary: NormalizedEvent;
  relatedCount: number;
}

type FeedFilter = "all" | "macro" | "stocks" | "x" | "newswires";

export function App() {
  const [events, setEvents] = useState<NormalizedEvent[]>([]);
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [quotesFetchedAt, setQuotesFetchedAt] = useState<number | null>(null);
  const [statuses, setStatuses] = useState<SourceStatus[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [activeFilter, setActiveFilter] = useState<FeedFilter>("all");
  const [compactMode, setCompactMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [truthsOpen, setTruthsOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [stocksOpen, setStocksOpen] = useState(true);
  const [cryptoOpen, setCryptoOpen] = useState(false);
  const [expandedMarket, setExpandedMarket] = useState<string | null>(null);
  const [flashingMarkets, setFlashingMarkets] = useState<string[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );
  const notifiedEventIds = useRef(new Set<string>());
  const macroAlertStages = useRef(new Set<string>());
  const soundedEventIds = useRef(new Set<string>());
  const pageLoadedAt = useRef(Date.now());
  const lastMarketFlashCheck = useRef(pageLoadedAt.current);
  const flashTimeouts = useRef(new Map<string, number>());

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      const [eventsResult, quotesResult, statusResult] = await Promise.allSettled([
        fetch(EVENTS_API_URL),
        fetch(QUOTES_API_URL),
        fetch(STATUS_API_URL)
      ]);

      if (eventsResult.status === "fulfilled") {
        if (eventsResult.value.ok) {
          const eventsPayload = (await eventsResult.value.json()) as EventsResponse;
          if (active) {
            setEvents(eventsPayload.events);
            setEventsError(null);
          }
        } else if (active) {
          setEventsError(`Events HTTP ${eventsResult.value.status}`);
        }
      } else if (active) {
        setEventsError(
          eventsResult.reason instanceof Error
            ? eventsResult.reason.message
            : "Events request failed"
        );
      }

      if (quotesResult.status === "fulfilled") {
        if (quotesResult.value.ok) {
          const quotesPayload = (await quotesResult.value.json()) as QuotesResponse;
          if (active) {
            setQuotes(quotesPayload.quotes);
            setQuotesFetchedAt(Date.now());
            setQuotesError(null);
          }
        } else if (active) {
          setQuotesError(`Quotes HTTP ${quotesResult.value.status}`);
        }
      } else if (active) {
        setQuotesError(
          quotesResult.reason instanceof Error
            ? quotesResult.reason.message
            : "Quotes request failed"
        );
      }

      if (statusResult.status === "fulfilled") {
        if (statusResult.value.ok) {
          const statusPayload = (await statusResult.value.json()) as StatusResponse;
          if (active) {
            setStatuses(statusPayload.statuses);
          }
        }
      }
    }

    void loadDashboard();
    const intervalId = window.setInterval(() => {
      void loadDashboard();
    }, 10000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    for (const event of events) {
      const receivedAt = new Date(event.receivedAt).getTime();
      const isFreshSinceOpen = receivedAt >= pageLoadedAt.current - 5_000;

      if (
        event.source === "x" &&
        isFreshSinceOpen &&
        !notifiedEventIds.current.has(event.id)
      ) {
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification(`X alert: ${event.authors?.[0] ?? "watched account"}`, {
            body: event.body ?? event.title,
            tag: event.id
          });
        }
        if (soundEnabled && !soundedEventIds.current.has(event.id)) {
          playAlertTone("x");
          soundedEventIds.current.add(event.id);
        }
        notifiedEventIds.current.add(event.id);
      }

      if (event.source === "forex-factory") {
        const remainingMs = new Date(event.occurredAt).getTime() - now;
        if (remainingMs <= 0) {
          continue;
        }

        const thresholds = [
          { key: "60m", ms: 60 * 60 * 1000, label: "60 minutes" },
          { key: "15m", ms: 15 * 60 * 1000, label: "15 minutes" },
          { key: "5m", ms: 5 * 60 * 1000, label: "5 minutes" }
        ];

        for (const threshold of thresholds) {
          const stageKey = `${event.id}:${threshold.key}`;
          if (remainingMs <= threshold.ms && !macroAlertStages.current.has(stageKey)) {
            if (typeof Notification !== "undefined" && Notification.permission === "granted") {
              new Notification(`Red folder in ${threshold.label}`, {
                body: `${event.title} | ${event.body ?? "Forex Factory event"}`,
                tag: stageKey
              });
            }
            if (soundEnabled) {
              playAlertTone("macro");
            }
            macroAlertStages.current.add(stageKey);
          }
        }

        continue;
      }

      if (!isFreshSinceOpen || soundedEventIds.current.has(event.id)) {
        continue;
      }

      const urgentHeadline =
        event.importance === "critical" ||
        (event.importance === "high" &&
          (event.sourceType === "newswire" || event.sourceType === "government")) ||
        isGeoPoliticalEvent(event);

      if (urgentHeadline && soundEnabled) {
        playAlertTone(isGeoPoliticalEvent(event) ? "geo" : "headline");
        soundedEventIds.current.add(event.id);
      }
    }
  }, [events, now, soundEnabled]);

  useEffect(() => {
    const freshEvents = events.filter((event) => {
      const receivedAt = new Date(event.receivedAt).getTime();
      return receivedAt > lastMarketFlashCheck.current;
    });

    if (freshEvents.length === 0) {
      return;
    }

    const newestReceivedAt = Math.max(
      ...freshEvents.map((event) => new Date(event.receivedAt).getTime())
    );
    lastMarketFlashCheck.current = newestReceivedAt;

    const impactedMarkets = new Set<string>();
    for (const event of freshEvents) {
      if (
        event.importance !== "critical" &&
        event.importance !== "high" &&
        event.sourceType !== "newswire" &&
        event.sourceType !== "government" &&
        event.sourceType !== "social"
      ) {
        continue;
      }

      for (const label of getAffectedMarketLabels(event)) {
        impactedMarkets.add(label);
      }
    }

    if (impactedMarkets.size === 0) {
      return;
    }

    setFlashingMarkets((current) => [...new Set([...current, ...impactedMarkets])]);

    for (const label of impactedMarkets) {
      const existingTimeout = flashTimeouts.current.get(label);
      if (existingTimeout) {
        window.clearTimeout(existingTimeout);
      }

      const timeoutId = window.setTimeout(() => {
        setFlashingMarkets((current) => current.filter((item) => item !== label));
        flashTimeouts.current.delete(label);
      }, 4500);

      flashTimeouts.current.set(label, timeoutId);
    }
  }, [events]);

  useEffect(() => {
    return () => {
      for (const timeoutId of flashTimeouts.current.values()) {
        window.clearTimeout(timeoutId);
      }
      flashTimeouts.current.clear();
    };
  }, []);

  const sortedEvents = [...events].sort(
    (left, right) =>
      new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime()
  );
  const coreQuotes = quotes.filter((quote) => CORE_MARKET_LABELS.has(quote.label));
  const coreMarketCards = CORE_MARKET_ORDER.map((label) => {
    const quote = coreQuotes.find((item) => item.label === label);
    const relatedNews = sortedEvents.filter((event) => matchesMarketEvent(event, label)).slice(0, 3);

    return {
      label,
      quote,
      relatedNews,
      analysis: getMarketMoveAnalysis(label, quote, relatedNews)
    };
  })
    .filter((item) => item.quote)
    .sort((left, right) => {
      const leftScore = getMarketUrgencyScore(left.label, left.quote, left.relatedNews, flashingMarkets);
      const rightScore = getMarketUrgencyScore(right.label, right.quote, right.relatedNews, flashingMarkets);

      if (leftScore !== rightScore) {
        return rightScore - leftScore;
      }

      return CORE_MARKET_ORDER.indexOf(left.label as (typeof CORE_MARKET_ORDER)[number]) -
        CORE_MARKET_ORDER.indexOf(right.label as (typeof CORE_MARKET_ORDER)[number]);
    });
  const expandedMarketCard =
    expandedMarket ? coreMarketCards.find((item) => item.label === expandedMarket) ?? null : null;
  const stockRadar = TOP_STOCK_SYMBOLS.map((symbol) => {
    const quote = quotes.find((item) => item.symbol === symbol && item.label === symbol);
    const relatedNews = sortedEvents
      .filter((event) => event.symbols.includes(symbol) || textMentionsSymbol(event, symbol))
      .slice(0, 3);

    return {
      symbol,
      quote,
      relatedNews,
      analysis: getStockMoveAnalysis(quote, relatedNews)
    };
  }).sort((left, right) => {
    const leftMove = Math.abs(left.quote?.changePercent ?? 0);
    const rightMove = Math.abs(right.quote?.changePercent ?? 0);

    if (left.symbol === "NVDA") return -1;
    if (right.symbol === "NVDA") return 1;

    return rightMove - leftMove;
  });
  const keyStockRadar = stockRadar.slice(0, 6);
  const cryptoRadar = TOP_CRYPTO_SYMBOLS.map((symbol) => {
    const quote = quotes.find((item) => item.label === symbol);
    const relatedNews = sortedEvents
      .filter((event) => matchesCryptoEvent(event, symbol))
      .slice(0, 3);

    return {
      symbol,
      quote,
      relatedNews,
      analysis: getCryptoMoveAnalysis(quote, relatedNews)
    };
  }).sort((left, right) => {
    const leftMove = Math.abs(left.quote?.changePercent ?? 0);
    const rightMove = Math.abs(right.quote?.changePercent ?? 0);
    return rightMove - leftMove;
  });
  const groupedTimeline = groupEvents(sortedEvents);
  const cryptoNews = groupedTimeline
    .filter((group) => matchesCryptoEvent(group.primary))
    .slice(0, 30);
  const filteredTimeline = groupedTimeline
    .filter((group) => matchesFilter(group.primary, activeFilter))
    .slice(0, 24);
  const newsTimeline = groupedTimeline
    .filter((group) => group.primary.source !== "forex-factory")
    .filter((group) => matchesFilter(group.primary, activeFilter))
    .slice(0, 24);
  const geoAlerts = groupedTimeline
    .filter((group) => group.primary.source !== "forex-factory")
    .filter((group) => isGeoPoliticalEvent(group.primary))
    .slice(0, 4);

  const xPosts = events
    .filter((event) => event.source === "x")
    .sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime()
    )
    .slice(0, 5);
  const truthPosts = events
    .filter((event) => event.source === "truth-social")
    .sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime()
    )
    .slice(0, 5);
  const whiteHouseLiveEvents = events
    .filter((event) => event.source === "white-house-live")
    .sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime()
    );
  const whiteHouseLivePrimary = whiteHouseLiveEvents[0];

  const justInItems = filteredTimeline
    .filter((group) => group.primary.source !== "forex-factory")
    .filter(
      (group) =>
        group.primary.importance === "critical" ||
        group.primary.importance === "high" ||
        group.primary.sourceType === "newswire" ||
        group.primary.sourceType === "social"
    )
    .filter((group) => isUrgentJustInCandidate(group.primary, now))
    .sort((left, right) => rankJustInGroup(right, now) - rankJustInGroup(left, now))
    .filter((group, index, groups) => !isDuplicateJustInGroup(group, groups.slice(0, index)))
    .slice(0, 4)
    .map((group) => ({
      id: group.primary.id,
      title: group.primary.title,
      source: group.primary.source,
      sourceType: group.primary.sourceType,
      timestamp: group.primary.occurredAt,
      importance: group.primary.importance,
      category: getResearchStackCategory(group.primary),
      isPast: isDullerPastItem(group.primary, now),
      relatedCount: group.relatedCount,
      detail:
        group.primary.body ??
        group.primary.authors?.join(", ") ??
        "New market item"
    }));

  const rawCalendarCards = events
    .filter((event) => event.source === "forex-factory")
    .filter((event) => event.importance === "critical" || event.importance === "high")
    .sort(
      (left, right) =>
        new Date(left.occurredAt).getTime() - new Date(right.occurredAt).getTime()
    )
    .slice(0, 120);
  const calendarWeekRange = getTradingWeekRange(now);
  const calendarCards = rawCalendarCards.filter((event) => {
    const occurredAt = new Date(event.occurredAt).getTime();
    return occurredAt >= calendarWeekRange.start.getTime() && occurredAt <= calendarWeekRange.end.getTime();
  });
  const visibleCalendarCards = calendarCards.length > 0 ? calendarCards : rawCalendarCards;
  const calendarSections = groupCalendarEvents(visibleCalendarCards);
  const nextCalendarEvent = visibleCalendarCards.find(
    (event) => new Date(event.occurredAt).getTime() > now
  );
  const calendarWeekLabel = getCalendarWeekLabel(calendarWeekRange.start, calendarWeekRange.end);
  const upcomingCalendarCount = visibleCalendarCards.filter(
    (event) => new Date(event.occurredAt).getTime() > now
  ).length;
  const xStatus = statuses.find((status) => status.source === "x");
  const truthStatus = statuses.find((status) => status.source === "truth-social");
  const calendarStatus = statuses.find((status) => status.source === "macro-calendar");
  const rssStatus = statuses.find((status) => status.source === "rss-news");
  const xBlocked = xStatus?.message?.includes("CreditsDepleted") ?? false;
  const xHealthy = xStatus?.ok ?? xPosts.length > 0;
  const truthHealthy = truthStatus?.ok ?? truthPosts.length > 0;
  const rssHealthy = rssStatus?.ok ?? events.some((event) => event.tags?.includes("rss-news"));
  const calendarHealthy =
    calendarStatus?.ok ??
    (visibleCalendarCards.length > 0 || events.some((event) => event.source === "forex-factory"));
  const quotesHealthy = quotes.length > 0 && !quotesError;
  const sourceCards = [
    {
      label: "X Watchlist",
      status: xStatus,
      ok: xHealthy && !xBlocked,
      blocked: xBlocked,
      fallbackMessage: "Waiting on official X API credits"
    },
    {
      label: "Truth Social",
      status: truthStatus,
      ok: truthHealthy,
      blocked: false,
      fallbackMessage: "Unofficial public Truth collector"
    },
    {
      label: "RSS News",
      status: rssStatus,
      ok: rssHealthy,
      blocked: false,
      fallbackMessage: "CNBC and CNN Markets feed collector"
    },
    {
      label: "Forex Factory",
      status: calendarStatus,
      ok: calendarHealthy,
      blocked: false,
      fallbackMessage: "Hourly calendar export with cached fallback"
    }
  ];
  const filterOptions: Array<{ id: FeedFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "macro", label: "Macro" },
    { id: "stocks", label: "Stocks" },
    { id: "x", label: "X" },
    { id: "newswires", label: "Newswires" }
  ];
  const sourceDeskHighlights = sortedEvents
    .filter((event) => isResearchStackEvent(event))
    .sort((left, right) => getResearchStackScore(right, now) - getResearchStackScore(left, now));
  const priorityDeskSignals = sourceDeskHighlights.slice(0, 3);
  const expandedMarketSourceDesk =
    expandedMarketCard
      ? sourceDeskHighlights.filter((event) => matchesMarketEvent(event, expandedMarketCard.label)).slice(0, 4)
      : [];
  const expandedMarketLenses = expandedMarketCard
    ? getMarketLensTags(expandedMarketCard.label, expandedMarketCard.relatedNews, expandedMarketSourceDesk)
    : [];
  const sourceDeskBuckets = buildResearchStackBuckets(sortedEvents, now);
  const macroDeskCount = sortedEvents.filter((event) => getResearchStackCategory(event) === "macro").length;
  const geoDeskCount = sortedEvents.filter((event) => getResearchStackCategory(event) === "geo").length;
  const policyDeskCount = sortedEvents.filter((event) => getResearchStackCategory(event) === "policy").length;
  const filingsDeskCount = sortedEvents.filter((event) => getResearchStackCategory(event) === "filings").length;
  const showStockRadar = activeFilter === "all" || activeFilter === "stocks";
  const showCalendarPanel = activeFilter === "all" || activeFilter === "macro";
  const showOperatorView = activeFilter === "all" || activeFilter === "x";

  return (
    <main className={`shell ${compactMode ? "compact-mode" : ""}`}>
      <header className="topbar">
        <div>
          <p className="eyebrow">Market News Bot</p>
          <h1>Trader board</h1>
        </div>
        <div className="topbar-right">
          <div className="topbar-clock">
            <span className="clock-date">{formatCalendarDate(now)}</span>
            <strong className="clock-time">{formatClockTime(now)}</strong>
          </div>
          <div className="topbar-meta">
            <button
              className="notify-button"
              onClick={() => {
                if (typeof Notification === "undefined") {
                  setNotificationPermission("unsupported");
                  return;
                }

                void Notification.requestPermission().then((permission) => {
                  setNotificationPermission(permission);
                });
              }}
              type="button"
            >
              Alerts: {formatPermission(notificationPermission)}
            </button>
            <button
              className="notify-button"
              onClick={() => {
                setCompactMode((value) => !value);
              }}
              type="button"
            >
              View: {compactMode ? "Compact" : "Comfort"}
            </button>
            <button
              className="notify-button"
              onClick={() => {
                setSoundEnabled((value) => !value);
              }}
              type="button"
            >
              Sound: {soundEnabled ? "On" : "Off"}
            </button>
            <span className={`status-badge ${xBlocked ? "status-off" : xHealthy ? "status-on" : "status-warn"}`}>
              X {xBlocked ? "Billing Blocked" : xHealthy ? "Live" : "Waiting"}
            </span>
            <span className={`status-badge ${calendarHealthy ? "status-on" : "status-warn"}`}>
              Calendar {calendarHealthy ? "Live" : "Cached"}
            </span>
            <span className={`status-badge ${quotesHealthy ? "status-on" : "status-off"}`}>
              Quotes {quotesHealthy ? "Live" : "Offline"}
            </span>
            <span>{coreMarketCards.length} markets</span>
            <span>{filteredTimeline.length} grouped stories</span>
            <span>{upcomingCalendarCount} upcoming red folders</span>
          </div>
        </div>
      </header>

      <section className="filter-bar">
        {filterOptions.map((option) => (
          <button
            className={`filter-chip ${activeFilter === option.id ? "filter-chip-active" : ""}`}
            key={option.id}
            onClick={() => {
              setActiveFilter(option.id);
            }}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </section>

      <section className="quote-strip">
        {coreMarketCards.length > 0 ? (
          coreMarketCards.map(({ quote, relatedNews, analysis }) => {
            if (!quote) {
              return null;
            }
            const positive = quote.change >= 0;
            return (
              <article
                className={`quote-card ${positive ? "quote-up" : "quote-down"} ${flashingMarkets.includes(quote.label) ? "quote-card-flash" : ""}`}
                key={`${quote.label}-${quote.symbol}`}
                onClick={() => {
                  setExpandedMarket((current) => (current === quote.label ? null : quote.label));
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setExpandedMarket((current) => (current === quote.label ? null : quote.label));
                  }
                }}
              >
                <div className="quote-label-row">
                  <p className="label">{quote.label}</p>
                  {flashingMarkets.includes(quote.label) ? (
                    <span className="quote-flag">HOT</span>
                  ) : relatedNews.length > 0 ? (
                    <span className="quote-flag quote-flag-muted">NEW</span>
                  ) : null}
                </div>
                <div className="quote-price-row">
                  <h2>{formatPrice(quote.price)}</h2>
                  <MiniSparkline
                    history={quote.history}
                    isPositive={positive}
                    label={`${quote.label} mini chart`}
                  />
                </div>
                <p className="quote-note">
                  {getQuoteDisplayNote(quote)}
                </p>
                <span className={`quote-freshness ${getQuoteFreshnessClass(quotesFetchedAt, now)}`}>
                  {formatQuoteFreshness(quotesFetchedAt, now)}
                </span>
                <div className="quote-change">
                  <span>{positive ? "Up" : "Down"}</span>
                  <strong>
                    {positive ? "+" : ""}
                    {quote.change.toFixed(2)} ({positive ? "+" : ""}
                    {quote.changePercent.toFixed(2)}%)
                  </strong>
                </div>
                <p className="quote-catalyst">{analysis}</p>
                {relatedNews[0]?.url ? (
                  <a className="link quote-link" href={relatedNews[0].url} target="_blank" rel="noreferrer">
                    {relatedNews[0].title}
                  </a>
                ) : null}
              </article>
            );
          })
        ) : quotesError ? (
          <article className="empty-state">
            <p className="label">Market watch</p>
            <h3>Quotes unavailable</h3>
            <p>{quotesError}</p>
          </article>
        ) : (
          <article className="empty-state">
            <p className="label">Market watch</p>
            <h3>Quotes loading</h3>
            <p>The API will populate gold, crude, Nasdaq, SPX, and ES here.</p>
          </article>
        )}
      </section>

      {expandedMarketCard?.quote ? (
        <section className="panel market-detail-panel">
          <div className="panel-header">
            <h2>{expandedMarketCard.label}</h2>
            <span>Expanded market detail</span>
          </div>
          <div className="market-detail-grid">
            <div className="market-detail-summary">
              <div className="market-detail-header">
                <div>
                  <p className="label">{getQuoteDisplayNote(expandedMarketCard.quote)}</p>
                  <h3>{formatPrice(expandedMarketCard.quote.price)}</h3>
                </div>
                <MiniSparkline
                  history={expandedMarketCard.quote.history}
                  isPositive={expandedMarketCard.quote.change >= 0}
                  label={`${expandedMarketCard.label} expanded mini chart`}
                />
              </div>
              <p className="market-detail-move">
                {expandedMarketCard.quote.change >= 0 ? "+" : ""}
                {expandedMarketCard.quote.change.toFixed(2)} ({expandedMarketCard.quote.change >= 0 ? "+" : ""}
                {expandedMarketCard.quote.changePercent.toFixed(2)}%)
              </p>
              <p className="market-detail-analysis">{expandedMarketCard.analysis}</p>
              {expandedMarketLenses.length > 0 ? (
                <div className="market-detail-lenses">
                  {expandedMarketLenses.map((lens) => (
                    <span className="market-lens-badge" key={lens}>
                      {lens}
                    </span>
                  ))}
                </div>
              ) : null}
              <span className={`quote-freshness market-detail-freshness ${getQuoteFreshnessClass(quotesFetchedAt, now)}`}>
                {formatQuoteFreshness(quotesFetchedAt, now)}
              </span>
            </div>
            <div className="market-detail-news">
              <div className="panel-header panel-header-tight">
                <h2>Related Headlines</h2>
                <span>{expandedMarketCard.relatedNews.length + expandedMarketSourceDesk.length} matched</span>
              </div>
              {expandedMarketCard.relatedNews.length > 0 || expandedMarketSourceDesk.length > 0 ? (
                <div className="market-detail-news-list">
                  {expandedMarketCard.relatedNews.map((event) => (
                    <article className="news-card terminal-card market-detail-card" key={event.id}>
                      <div className="card-meta">
                        <div className="card-meta-row">
                          <p className="label">{formatSourceLabel(event)}</p>
                          <span className={`pill pill-${event.importance}`}>{event.importance}</span>
                        </div>
                        <div className="card-meta-row">
                          <span className="timestamp">{formatTimestamp(event.occurredAt)}</span>
                        </div>
                      </div>
                      <h3 className="card-title">{event.title}</h3>
                      <p className="card-body">{event.body ?? "No details available."}</p>
                      {event.url ? (
                        <a className="link" href={event.url} target="_blank" rel="noreferrer">
                          Open source
                        </a>
                      ) : null}
                    </article>
                  ))}
                  {expandedMarketSourceDesk.map((event) => (
                    <article className="news-card terminal-card market-detail-card" key={`${event.id}-desk`}>
                      <div className="card-meta">
                        <div className="card-meta-row">
                          <p className="label">{getResearchStackLabel(event)}</p>
                          <div className="card-meta-tags">
                            <span className={`pill pill-${event.importance}`}>{event.importance}</span>
                            <span className="category-badge">{getResearchStackCategoryLabel(getResearchStackCategory(event))}</span>
                          </div>
                        </div>
                        <div className="card-meta-row">
                          <span className="timestamp">{formatTimestamp(event.occurredAt)}</span>
                        </div>
                      </div>
                      <h3 className="card-title">{event.title}</h3>
                      <p className="card-body">{getResearchStackAnalysis(event)}</p>
                      {event.url ? (
                        <a className="link" href={event.url} target="_blank" rel="noreferrer">
                          Open source
                        </a>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : (
                <article className="empty-state">
                  <p className="label">Catalyst watch</p>
                  <h3>No strong linked headline yet</h3>
                  <p>This market is moving, but nothing in the current feed is a confident match yet.</p>
                </article>
              )}
            </div>
          </div>
        </section>
      ) : null}

      <section className={`panel stock-radar-shell ${showStockRadar ? "" : "panel-muted"}`}>
        <div className="panel-header">
          <h2>Top 10 Stocks</h2>
          <span>
            {showStockRadar
              ? "NVDA first, biggest movers next"
              : "Switch to Stocks or All to focus this section"}
          </span>
        </div>
        {showStockRadar ? (
          <div className="stock-radar-grid">
            {keyStockRadar.map((item) => {
              const positive = (item.quote?.change ?? 0) >= 0;
              return (
                <article
                  className={`stock-card ${positive ? "quote-up" : "quote-down"} ${item.symbol === "NVDA" ? "stock-card-featured" : ""}`}
                  key={item.symbol}
                >
                  <div className="row-inline">
                    <p className="label">{item.symbol}</p>
                    <span className={`pill ${item.relatedNews.length > 0 ? "pill-high" : "pill-low"}`}>
                      {item.relatedNews.length > 0 ? "news match" : "no match"}
                    </span>
                  </div>
                  <div className="stock-price-row">
                    <div>
                      <h3>{item.quote ? formatPrice(item.quote.price) : "--"}</h3>
                      <p className="stock-change">
                        {item.quote
                          ? `${positive ? "+" : ""}${item.quote.change.toFixed(2)} (${positive ? "+" : ""}${item.quote.changePercent.toFixed(2)}%)`
                          : "Waiting on quote"}
                      </p>
                    </div>
                    <MiniSparkline
                      history={item.quote?.history}
                      isPositive={positive}
                      label={`${item.symbol} mini chart`}
                    />
                  </div>
                  <p>{item.analysis}</p>
                  {item.relatedNews[0] ? (
                    <a
                      className="link stock-news-link"
                      href={item.relatedNews[0].url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.relatedNews[0].title}
                    </a>
                  ) : (
                    <span className="timestamp">No matching headline in current feed</span>
                  )}
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      <section className="grid grid-triple">
        <div className="panel panel-tall">
          <div className="panel-header">
            <h2>News Timeline</h2>
            <span>Grouped stories from feeds and alerts</span>
          </div>
          <div className="scroll-stack">
            {newsTimeline.length > 0 ? (
              newsTimeline.map((group) => {
                const item = group.primary;
                return (
                <article
                  className={`news-card terminal-card timeline-card ${isDullerPastItem(item, now) ? "is-past" : ""}`}
                  key={item.id}
                >
                  <div className="card-meta">
                    <div className="card-meta-row">
                      <p className="label">{formatSourceLabel(item)}</p>
                      <div className="card-meta-tags">
                        {group.relatedCount > 1 ? (
                          <span className="story-count">+{group.relatedCount - 1} related</span>
                        ) : null}
                        <span className={`pill pill-${item.importance}`}>{item.importance}</span>
                      </div>
                    </div>
                    <div className="card-meta-row">
                      <span className="timestamp">{formatTimestamp(item.occurredAt)}</span>
                      <span className="timestamp">
                        {item.sourceType === "macro"
                          ? formatMacroStatus(item.occurredAt, now)
                          : `${formatLatency(item.receivedAt, item.occurredAt)} received`}
                      </span>
                    </div>
                  </div>
                  <h3 className="card-title">{item.title}</h3>
                  <p className="card-body">{item.body ?? item.authors?.join(", ") ?? "No details available."}</p>
                  <div className="card-footer row-inline">
                    <span className="meta-chip">
                      {item.symbols.length > 0 ? item.symbols.join(" / ") : item.countries.join(" / ") || "General"}
                    </span>
                    {item.url ? (
                      <a className="link" href={item.url} target="_blank" rel="noreferrer">
                        Open source
                      </a>
                    ) : null}
                  </div>
                </article>
                );
              })
            ) : (
              <article className={`empty-state ${xBlocked ? "error-state" : ""}`}>
                <p className="label">News feed</p>
                <h3>{xBlocked ? "X blocked, waiting on feed headlines" : "No matching stories yet"}</h3>
                <p>
                  {xBlocked
                    ? "The official X API is rejecting requests until credits are added, but RSS and headline feeds will still show here."
                    : "Wait for the next batch of feed stories to arrive."}
                </p>
              </article>
            )}
          </div>
        </div>

        <div className={`panel panel-tall ${showCalendarPanel ? "" : "panel-muted"}`}>
          <div className="panel-header">
            <h2>Red Folder</h2>
            <span>
              {showCalendarPanel
                ? "Forex Factory red + orange folders for the full week"
                : "Switch to Macro or All to focus this section"}
            </span>
          </div>
          {showCalendarPanel ? (
            <div className="scroll-stack calendar-scroll">
              {eventsError ? (
                <article className="empty-state error-state">
                  <p className="label">Connection error</p>
                  <h3>Events are unavailable</h3>
                  <p>{eventsError}</p>
                </article>
              ) : visibleCalendarCards.length > 0 ? (
                <div className="calendar-table">
                  <div className="calendar-summary">
                    <div className="calendar-summary-card">
                      <p className="label">This Week</p>
                      <strong>{calendarWeekLabel}</strong>
                      <span>Red and orange folder events for the active trading week</span>
                    </div>
                    <div className="calendar-summary-card">
                      <p className="label">Next Event</p>
                      {nextCalendarEvent ? (
                        <>
                          <strong>{nextCalendarEvent.title}</strong>
                          <span>{formatCalendarTimeOnly(nextCalendarEvent.occurredAt)}</span>
                        </>
                      ) : (
                        <>
                          <strong>No upcoming events</strong>
                          <span>Waiting for the next weekly calendar batch</span>
                        </>
                      )}
                    </div>
                    <div className="calendar-summary-card calendar-summary-timer">
                      <p className="label">Time Until Release</p>
                      {nextCalendarEvent ? (
                        <>
                          <strong className={getTimerUrgencyClass(nextCalendarEvent.occurredAt, now)}>
                            {formatCountdown(nextCalendarEvent.occurredAt, now)}
                          </strong>
                          <span>{getCalendarCurrency(nextCalendarEvent)} • {getCalendarImpactLabel(nextCalendarEvent)} folder</span>
                        </>
                      ) : (
                        <>
                          <strong>Waiting</strong>
                          <span>No upcoming event in the loaded week</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="calendar-table-body">
                    {calendarSections.map((section) => (
                      <div className="calendar-day-section" key={section.key}>
                        <div className="calendar-day-label">{section.label}</div>
                        <div className="calendar-day-items">
                          {getCalendarBuckets(section.events, now).map((bucket) =>
                            bucket.events.length > 0 ? (
                              <div className="calendar-bucket" key={`${section.key}-${bucket.key}`}>
                                <div className="calendar-bucket-label">{bucket.label}</div>
                                <div className="calendar-bucket-items">
                                  {bucket.events.map((item) => {
                                    const past = new Date(item.occurredAt).getTime() <= now;
                                    const impactLabel = getCalendarImpactLabel(item);
                                    return (
                                      <article
                                        className={`calendar-list-row ${past ? "is-past" : getUrgencyClass(item.occurredAt, now)}`}
                                        key={item.id}
                                      >
                                        <div className="calendar-list-top">
                                          <div className="calendar-list-time">
                                            <strong>{formatCalendarTimeOnly(item.occurredAt)}</strong>
                                            <span>{past ? "released" : formatCalendarStatus(item.occurredAt, now)}</span>
                                          </div>
                                          <div className="calendar-list-currency">
                                            {getCalendarCurrency(item)}
                                          </div>
                                          <div className="calendar-list-impact">
                                            <span
                                              className={`folder-chip folder-chip-${impactLabel.toLowerCase()}`}
                                            >
                                              {impactLabel}
                                            </span>
                                          </div>
                                        </div>
                                        <div className="calendar-list-event">
                                          <h3>{item.title}</h3>
                                          <p>{getCalendarEventDescription(item)}</p>
                                          <span className="calendar-list-countdown">
                                            {past ? "released" : formatCountdown(item.occurredAt, now)}
                                          </span>
                                        </div>
                                      </article>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <article className="empty-state">
                  <p className="label">Calendar</p>
                  <h3>No high impact events loaded yet</h3>
                  <p>Forex Factory updates hourly, so this list will refresh on that cadence.</p>
                </article>
              )}
            </div>
          ) : null}
        </div>

        <div className="panel panel-tall">
          <div className="panel-header">
            <h2>Just In</h2>
            <span>Breaking headlines and high-priority alerts</span>
          </div>
          <div className="scroll-stack">
            <article className="geo-mini-panel">
              <div className="panel-header panel-header-tight">
                <h2>Geo / War Alert</h2>
                <span>Conflict, military, sanctions</span>
              </div>
              <div className="geo-mini-stack">
                {geoAlerts.length > 0 ? (
                  geoAlerts.map((group) => {
                    const item = group.primary;
                    return (
                      <article className="geo-card" key={item.id}>
                        <div className="card-meta">
                          <div className="card-meta-row">
                            <p className="label">{formatSourceLabel(item)}</p>
                            <div className="card-meta-tags">
                              {group.relatedCount > 1 ? (
                                <span className="story-count">+{group.relatedCount - 1} related</span>
                              ) : null}
                              <span className={`pill pill-${item.importance}`}>{item.importance}</span>
                            </div>
                          </div>
                        </div>
                        <h3 className="card-title">{item.title}</h3>
                        <p className="card-body">{item.body ?? "Geopolitical headline"}</p>
                        <div className="card-footer row-inline">
                          <span className="timestamp">{formatTimestamp(item.occurredAt)}</span>
                          <span className="meta-chip">
                            {item.symbols.length > 0
                              ? item.symbols.join(" / ")
                              : item.countries.join(" / ") || "Geo"}
                          </span>
                        </div>
                      </article>
                    );
                  })
                ) : (
                  <article className="empty-state">
                    <p className="label">Geo monitor</p>
                    <h3>No active geopolitical alerts yet</h3>
                    <p>Conflict and defense headlines will surface here first.</p>
                  </article>
                )}
              </div>
            </article>

            {justInItems.length > 0 ? (
              justInItems.map((item) => (
                <article
                  className={`news-card terminal-card just-in-card ${item.isPast ? "is-past" : ""}`}
                  key={item.id}
                >
                  <div className="card-meta">
                    <div className="card-meta-row">
                      <p className="label">{formatAlertSource(item.source)}</p>
                      <div className="card-meta-tags">
                        <span className="timestamp">
                          {item.relatedCount > 1 ? `${item.relatedCount} hits` : item.sourceType}
                        </span>
                        <span className={`pill pill-${item.importance}`}>{item.importance}</span>
                        <span className="category-badge">{getResearchStackCategoryLabel(item.category)}</span>
                      </div>
                    </div>
                    <div className="card-meta-row">
                      <span className="timestamp">{formatTimestamp(item.timestamp)}</span>
                    </div>
                  </div>
                  <h3 className="card-title">{item.title}</h3>
                  <p className="card-body">{item.detail}</p>
                </article>
              ))
            ) : (
              <article className="empty-state">
                <p className="label">Alerts</p>
                <h3>No fresh headline alerts yet</h3>
                <p>This rail is reserved for breaking feed items and higher-priority headlines.</p>
              </article>
            )}
          </div>
        </div>
      </section>

      <section className="panel truth-panel">
        <button
          aria-expanded={truthsOpen}
          className="diagnostics-toggle"
          onClick={() => {
            setTruthsOpen((value) => !value);
          }}
          type="button"
        >
          <div>
            <p className="label">Truth Social</p>
            <h2>Trump Truths</h2>
          </div>
          <span>{truthsOpen ? "Hide" : "Show"}</span>
        </button>
        {truthsOpen ? (
          <div className="truth-strip">
            {truthPosts.length > 0 ? (
              truthPosts.map((post) => (
                <article className="news-card terminal-card truth-card" key={post.id}>
                  <div className="card-meta">
                    <div className="card-meta-row">
                      <p className="label">@{post.authors?.[0] ?? "truthsocial"}</p>
                      <div className="card-meta-tags">
                        <span className="timestamp">{formatTimestamp(post.occurredAt)}</span>
                        <span className={`pill pill-${post.importance}`}>{post.importance}</span>
                      </div>
                    </div>
                  </div>
                  <p className="card-body">{post.body ?? "No Truth body available."}</p>
                  {post.url ? (
                    <a className="link" href={post.url} target="_blank" rel="noreferrer">
                      Open Truth
                    </a>
                  ) : null}
                </article>
              ))
            ) : (
              <article className={`empty-state ${truthStatus?.ok === false ? "error-state" : ""}`}>
                <p className="label">Truth Social</p>
                <h3>No Trump Truths loaded yet</h3>
                <p>
                  {truthStatus?.message ??
                    "The unofficial public collector is ready. Once it pulls posts, the latest five will appear here."}
                </p>
              </article>
            )}
          </div>
        ) : null}
      </section>

      <section className="panel white-house-live-panel">
        <div className="panel-header">
          <h2>White House Live</h2>
          <span>Official speaking alerts and stream page</span>
        </div>
        {whiteHouseLivePrimary ? (
          <div className="white-house-live-grid">
            <article className="news-card terminal-card white-house-live-card">
              <div className="card-meta">
                <div className="card-meta-row">
                  <p className="label">Official White House</p>
                  <div className="card-meta-tags">
                    <span className="timestamp">{formatTimestamp(whiteHouseLivePrimary.occurredAt)}</span>
                    <span className={`pill pill-${whiteHouseLivePrimary.importance}`}>{whiteHouseLivePrimary.importance}</span>
                  </div>
                </div>
              </div>
              <h3 className="card-title">{whiteHouseLivePrimary.title}</h3>
              <p className="card-body">
                {whiteHouseLivePrimary.body ?? "Official White House speaking update."}
              </p>
              <div className="card-footer row-inline">
                <span className="meta-chip">
                  {new Date(whiteHouseLivePrimary.occurredAt).getTime() > now
                    ? formatCountdown(whiteHouseLivePrimary.occurredAt, now)
                    : "Live or recently posted"}
                </span>
                <a className="link" href="https://www.whitehouse.gov/live/" target="_blank" rel="noreferrer">
                  Open official stream
                </a>
              </div>
            </article>
            <div className="white-house-live-frame">
              {getEmbeddableVideoUrl(whiteHouseLivePrimary.url) ? (
                <iframe
                  allow="autoplay; encrypted-media; picture-in-picture"
                  referrerPolicy="strict-origin-when-cross-origin"
                  src={getEmbeddableVideoUrl(whiteHouseLivePrimary.url) ?? undefined}
                  title="White House Live"
                />
              ) : (
                <div className="white-house-live-fallback">
                  <p className="label">Stream View</p>
                  <h3>Official page blocks embeds</h3>
                  <p>
                    The White House live page refuses iframe connections. When the official source is a
                    White House YouTube video, we can embed it here. Otherwise this stays as a clean launch pad.
                  </p>
                  <a
                    className="link"
                    href={whiteHouseLivePrimary.url ?? "https://www.whitehouse.gov/live/"}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open current White House source
                  </a>
                </div>
              )}
            </div>
          </div>
        ) : (
          <article className="empty-state">
            <p className="label">Official stream watch</p>
            <h3>No White House live item detected yet</h3>
            <p>The worker is monitoring the official White House live page for upcoming or active speaking events.</p>
          </article>
        )}
      </section>

      <section className="panel source-stack-panel">
        <button
          aria-expanded={sourcesOpen}
          className="diagnostics-toggle"
          onClick={() => {
            setSourcesOpen((value) => !value);
          }}
          type="button"
        >
          <div>
            <p className="label">Research Stack</p>
            <h2>Primary sources and cross-check tools</h2>
          </div>
          <span>{sourcesOpen ? "Hide" : "Show"}</span>
        </button>
        {sourcesOpen ? (
          <>
            <div className="source-stack-grid">
              {SOURCE_STACKS.map((source) => (
                <a
                  className="source-stack-card"
                  href={source.href}
                  key={source.title}
                  rel="noreferrer"
                  target="_blank"
                >
                  <div>
                    <p className="label">Source</p>
                    <h3>{source.title}</h3>
                  </div>
                  <p>{source.description}</p>
                </a>
              ))}
            </div>
            <div className="source-desk">
              <div className="panel-header panel-header-tight">
                <h2>Live Highlights</h2>
                <span>{sourceDeskHighlights.length} ranked source items</span>
              </div>
              <div className="source-desk-summary">
                <article className="source-summary-card">
                  <p className="label">Macro / Rates</p>
                  <strong>{macroDeskCount}</strong>
                  <span>Fed, Treasury, inflation, yields, and policy context</span>
                </article>
                <article className="source-summary-card">
                  <p className="label">Geo Risk</p>
                  <strong>{geoDeskCount}</strong>
                  <span>Conflict, sanctions, shipping lanes, energy spillover</span>
                </article>
                <article className="source-summary-card">
                  <p className="label">Trump / Policy</p>
                  <strong>{policyDeskCount}</strong>
                  <span>White House, tariffs, policy headlines, and secondary coverage</span>
                </article>
                <article className="source-summary-card">
                  <p className="label">Filings / Companies</p>
                  <strong>{filingsDeskCount}</strong>
                  <span>SEC, guidance, disclosures, and company-specific context</span>
                </article>
              </div>
              {priorityDeskSignals.length > 0 ? (
                <div className="source-priority-strip">
                  {priorityDeskSignals.map((event) => (
                    <article className="source-priority-card" key={`priority-${event.id}`}>
                      <div className="card-meta-row">
                        <p className="label">{getResearchStackLabel(event)}</p>
                        <div className="card-meta-tags">
                          <span className={`pill pill-${event.importance}`}>{event.importance}</span>
                          <span className="category-badge">
                            {getResearchStackCategoryLabel(getResearchStackCategory(event))}
                          </span>
                        </div>
                      </div>
                      <h3>{event.title}</h3>
                      <p>{getResearchStackAnalysis(event)}</p>
                    </article>
                  ))}
                </div>
              ) : null}
              <div className="source-desk-grid scroll-stack source-desk-scroll">
                {sourceDeskHighlights.length > 0 ? (
                  sourceDeskHighlights.map((event) => (
                    <article className="news-card terminal-card source-desk-card" key={event.id}>
                      <div className="card-meta">
                        <div className="card-meta-row">
                          <p className="label">{getResearchStackLabel(event)}</p>
                          <div className="card-meta-tags">
                            <span className="timestamp">{formatTimestamp(event.occurredAt)}</span>
                            <span className={`pill pill-${event.importance}`}>{event.importance}</span>
                            <span className="category-badge">
                              {getResearchStackCategoryLabel(getResearchStackCategory(event))}
                            </span>
                          </div>
                        </div>
                      </div>
                      <h3 className="card-title">{event.title}</h3>
                      <p className="card-body">
                        {event.body ?? "Primary-source update"}
                      </p>
                      <p className="source-desk-analysis">{getResearchStackAnalysis(event)}</p>
                      <div className="card-footer row-inline">
                        <span className="meta-chip">
                          {event.symbols.length > 0
                            ? event.symbols.join(" / ")
                            : event.countries.join(" / ") || "Cross-check"}
                        </span>
                        {event.url ? (
                          <a className="link" href={event.url} target="_blank" rel="noreferrer">
                            Open source
                          </a>
                        ) : null}
                      </div>
                    </article>
                  ))
                ) : (
                  <article className="empty-state">
                    <p className="label">Source desk</p>
                    <h3>Waiting on official-source highlights</h3>
                    <p>Fed, Treasury, SEC, defense, and major market-source headlines will surface here.</p>
                  </article>
                )}
              </div>
              <div className="source-desk-lanes">
                {sourceDeskBuckets.map((bucket) => (
                  <div className="source-lane" key={bucket.key}>
                    <div className="panel-header panel-header-tight">
                      <h2>{bucket.label}</h2>
                      <span>{bucket.items.length} live items</span>
                    </div>
                    <div className="source-lane-stack">
                      {bucket.items.length > 0 ? (
                        bucket.items.map((event) => (
                          <article className="news-card terminal-card source-lane-card" key={event.id}>
                            <div className="card-meta">
                              <div className="card-meta-row">
                                <p className="label">{getResearchStackLabel(event)}</p>
                                <div className="card-meta-tags">
                                  <span className="timestamp">{formatTimestamp(event.occurredAt)}</span>
                                  <span className={`pill pill-${event.importance}`}>{event.importance}</span>
                                  <span className="category-badge">
                                    {getResearchStackCategoryLabel(getResearchStackCategory(event))}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <h3 className="card-title">{event.title}</h3>
                            <p className="source-lane-analysis">{getResearchStackAnalysis(event)}</p>
                          </article>
                        ))
                      ) : (
                        <article className="empty-state">
                          <p className="label">{bucket.label}</p>
                          <h3>No current highlights</h3>
                          <p>This lane will fill as matching source updates hit the feed.</p>
                        </article>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </section>

      <section className="panel crypto-shell">
        <button
          aria-expanded={cryptoOpen}
          className="diagnostics-toggle"
          onClick={() => {
            setCryptoOpen((value) => !value);
          }}
          type="button"
        >
          <div>
            <p className="label">Crypto</p>
            <h2>Crypto</h2>
          </div>
          <span>{cryptoOpen ? "Hide" : "Show"}</span>
        </button>
        {cryptoOpen ? (
          <div className="crypto-drawer">
            <section className="crypto-panel">
              <div className="panel-header">
                <h2>Top 10 Moving Cryptos</h2>
                <span>Live movers with matching crypto headlines</span>
              </div>
              <div className="crypto-grid">
                {cryptoRadar.map((item) => {
                  const positive = (item.quote?.change ?? 0) >= 0;
                  return (
                    <article
                      className={`stock-card crypto-card ${positive ? "quote-up" : "quote-down"}`}
                      key={item.symbol}
                    >
                      <div className="row-inline">
                        <p className="label">{item.symbol}</p>
                        <span className={`pill ${item.relatedNews.length > 0 ? "pill-high" : "pill-low"}`}>
                          {item.relatedNews.length > 0 ? "news match" : "quiet"}
                        </span>
                      </div>
                      <div className="stock-price-row">
                        <div>
                          <h3>{item.quote ? formatPrice(item.quote.price) : "--"}</h3>
                          <p className="stock-change">
                            {item.quote
                              ? `${positive ? "+" : ""}${item.quote.change.toFixed(2)} (${positive ? "+" : ""}${item.quote.changePercent.toFixed(2)}%)`
                              : "Waiting on quote"}
                          </p>
                        </div>
                        <MiniSparkline
                          history={item.quote?.history}
                          isPositive={positive}
                          label={`${item.symbol} mini chart`}
                        />
                      </div>
                      <p>{item.analysis}</p>
                      {item.relatedNews[0]?.url ? (
                        <a
                          className="link stock-news-link"
                          href={item.relatedNews[0].url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {item.relatedNews[0].title}
                        </a>
                      ) : (
                        <span className="timestamp">No matching crypto headline in current feed</span>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="crypto-news-panel">
              <div className="panel-header">
                <h2>Crypto News Flow</h2>
                <span>Flooded crypto-related headlines and catalysts</span>
              </div>
              <div className="scroll-stack crypto-news-scroll">
                {cryptoNews.length > 0 ? (
                  cryptoNews.map((group) => {
                    const item = group.primary;
                    return (
                      <article
                        className={`news-card terminal-card timeline-card ${isDullerPastItem(item, now) ? "is-past" : ""}`}
                        key={`crypto-${item.id}`}
                      >
                        <div className="card-meta">
                          <div className="card-meta-row">
                            <p className="label">{formatSourceLabel(item)}</p>
                            <div className="card-meta-tags">
                              {group.relatedCount > 1 ? (
                                <span className="story-count">+{group.relatedCount - 1} related</span>
                              ) : null}
                              <span className={`pill pill-${item.importance}`}>{item.importance}</span>
                            </div>
                          </div>
                          <div className="card-meta-row">
                            <span className="timestamp">{formatTimestamp(item.occurredAt)}</span>
                            <span className="meta-chip">
                              {item.symbols.length > 0
                                ? item.symbols.join(" / ")
                                : "Crypto"}
                            </span>
                          </div>
                        </div>
                        <h3 className="card-title">{item.title}</h3>
                        <p className="card-body">{item.body ?? "Crypto market headline"}</p>
                        {item.url ? (
                          <a className="link" href={item.url} target="_blank" rel="noreferrer">
                            Open source
                          </a>
                        ) : null}
                      </article>
                    );
                  })
                ) : (
                  <article className="empty-state">
                    <p className="label">Crypto flow</p>
                    <h3>No crypto headlines yet</h3>
                    <p>The drawer will fill as crypto-related stories hit the feed.</p>
                  </article>
                )}
              </div>
            </section>
          </div>
        ) : null}
      </section>

      <section className="panel market-map-panel">
        <div className="panel-header">
          <h2>Market Map</h2>
          <span>Live S&amp;P 500 heatmap</span>
        </div>
        <div className={`market-map-frame ${compactMode ? "market-map-frame-compact" : ""}`}>
          <TradingViewHeatmap />
        </div>
      </section>

      <section className={`panel diagnostics-panel ${showOperatorView ? "" : "section-hidden"}`}>
        <button
          aria-expanded={diagnosticsOpen}
          className="diagnostics-toggle"
          onClick={() => {
            setDiagnosticsOpen((value) => !value);
          }}
          type="button"
        >
          <div>
            <p className="label">Diagnostics</p>
            <h2>Source health and X watchlist</h2>
          </div>
          <span>{diagnosticsOpen ? "Hide" : "Show"}</span>
        </button>
        {diagnosticsOpen ? (
          <div className="operator-grid diagnostics-content">
            <div className="status-grid">
              {sourceCards.map((source) => (
                <article
                  className={`source-card ${source.blocked ? "source-blocked" : source.ok ? "source-ok" : "source-warn"}`}
                  key={source.label}
                >
                  <div className="row-inline">
                    <p className="label">{source.label}</p>
                    <span>{source.blocked ? "Blocked" : source.ok ? "Live" : "Waiting"}</span>
                  </div>
                  <h3>{source.status?.eventCount ?? 0} new this cycle</h3>
                  <p>{source.status?.message ?? source.fallbackMessage}</p>
                  <span className="timestamp">
                    {source.status?.updatedAt ? `Updated ${formatTimestamp(source.status.updatedAt)}` : "Not checked yet"}
                  </span>
                </article>
              ))}
            </div>
            <div className="watchlist-mini">
              <div className="panel-header panel-header-tight">
                <h2>X Watchlist</h2>
                <span>Recent tracked posts</span>
              </div>
              <div className="scroll-stack compact-stack">
                {xPosts.length > 0 ? (
                  xPosts.map((post) => (
                    <article className="news-card terminal-card" key={post.id}>
                      <div>
                        <div className="row-inline">
                          <p className="label">@{post.authors?.[0] ?? "watched"}</p>
                          <span className={`pill pill-${post.importance}`}>{post.importance}</span>
                        </div>
                        <div className="row-inline">
                          <span className="timestamp">{formatTimestamp(post.occurredAt)}</span>
                          <span className="timestamp">{formatLatency(post.receivedAt, post.occurredAt)} received</span>
                        </div>
                        <p>{post.body ?? "No post body available."}</p>
                      </div>
                    </article>
                  ))
                ) : (
                  <article className={`empty-state ${xBlocked ? "error-state" : ""}`}>
                    <p className="label">Official X API</p>
                    <h3>{xBlocked ? "Credits depleted" : "No watched posts yet"}</h3>
                    <p>
                      {xBlocked
                        ? "Fund X API credits, keep a spend limit on, then restart the worker."
                        : xStatus?.message ?? "The worker is ready to show the latest five tracked X posts here."}
                    </p>
                  </article>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}

function TradingViewHeatmap() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    container.innerHTML = "";

    const widgetHost = document.createElement("div");
    widgetHost.className = "tradingview-widget-container__widget";

    const copyright = document.createElement("div");
    copyright.className = "tradingview-widget-copyright";
    copyright.innerHTML =
      '<a href="https://www.tradingview.com/heatmap/stock/?utm_source=localhost&utm_medium=widget&utm_campaign=stock-heatmap" rel="noopener nofollow" target="_blank"><span class="blue-text">Stock Heatmap</span></a><span class="trademark"> by TradingView</span>';

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-stock-heatmap.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      exchanges: [],
      dataSource: "SPX500",
      grouping: "sector",
      blockSize: "market_cap_basic",
      blockColor: "change",
      locale: "en",
      symbolUrl: "",
      colorTheme: "dark",
      hasTopBar: false,
      isDataSetEnabled: false,
      isZoomEnabled: true,
      hasSymbolTooltip: true,
      width: "100%",
      height: "100%"
    });

    container.appendChild(widgetHost);
    container.appendChild(copyright);
    container.appendChild(script);

    return () => {
      container.innerHTML = "";
    };
  }, []);

  return <div className="tradingview-widget-container market-map-widget" ref={containerRef} />;
}

function MiniSparkline({
  history,
  isPositive,
  label
}: {
  history: number[] | undefined;
  isPositive: boolean;
  label: string;
}) {
  if (!history || history.length < 2) {
    return <div aria-hidden="true" className="quote-sparkline quote-sparkline-empty" />;
  }

  const min = Math.min(...history);
  const max = Math.max(...history);
  const range = max - min || 1;
  const width = 80;
  const height = 42;
  const points = history
    .map((value, index) => {
      const x = (index / (history.length - 1)) * width;
      const y = height - ((value - min) / range) * (height - 4) - 2;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      aria-label={label}
      className={`quote-sparkline ${isPositive ? "quote-sparkline-up" : "quote-sparkline-down"}`}
      role="img"
      viewBox={`0 0 ${width} ${height}`}
    >
      <line className="quote-sparkline-baseline" x1="0" x2={width} y1={height / 2} y2={height / 2} />
      <polyline className="quote-sparkline-line" fill="none" points={points} />
    </svg>
  );
}

function formatCountdown(occurredAt: string, now: number) {
  const diffMs = Math.max(new Date(occurredAt).getTime() - now, 0);
  const totalSeconds = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }

  return `${minutes}m ${seconds}s`;
}

function formatMacroStatus(occurredAt: string, now: number) {
  const diffMs = new Date(occurredAt).getTime() - now;
  if (diffMs <= 0) {
    return "Released";
  }

  return formatCountdown(occurredAt, now);
}

function formatLatency(receivedAt: string, occurredAt: string) {
  const latencyMs = Math.max(
    new Date(receivedAt).getTime() - new Date(occurredAt).getTime(),
    0
  );

  if (latencyMs < 1000) {
    return `${latencyMs}ms`;
  }

  return `${(latencyMs / 1000).toFixed(1)}s`;
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric"
  }).format(new Date(value));
}

function formatCalendarDate(value: number) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(value);
}

function formatClockTime(value: number) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit"
  }).format(value);
}

function formatCalendarTimeOnly(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: value > 100 ? 2 : 3,
    maximumFractionDigits: value > 100 ? 2 : 3
  }).format(value);
}

function formatPermission(value: NotificationPermission | "unsupported") {
  if (value === "granted") return "On";
  if (value === "denied") return "Blocked";
  if (value === "unsupported") return "Unsupported";
  return "Enable";
}

function getEmbeddableVideoUrl(url?: string) {
  if (!url) return null;

  try {
    const parsed = new URL(url);

    if (parsed.hostname.includes("youtube.com")) {
      const videoId = parsed.searchParams.get("v");
      return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
    }

    if (parsed.hostname === "youtu.be") {
      const videoId = parsed.pathname.replace("/", "").trim();
      return videoId ? `https://www.youtube.com/embed/${videoId}` : null;
    }
  } catch {
    return null;
  }

  return null;
}

function getQuoteDisplayNote(quote: MarketQuote) {
  const labelMap: Record<string, string> = {
    XAUUSD: "Live gold market",
    "Light Crude Oil Futures (CL1!)": "Live crude market",
    "Nasdaq 100 E-mini Futures": "Live Nasdaq futures",
    "S&P 500 E-mini Futures (ES1!)": "Live S&P futures",
    QQQ: "Nasdaq ETF",
    SPX: "S&P 500 index",
    VIX: "Volatility index",
    BTC: "Bitcoin spot",
    ETH: "Ethereum spot",
    SOL: "Solana spot",
    XRP: "XRP spot",
    BNB: "BNB spot",
    DOGE: "Dogecoin spot",
    ADA: "Cardano spot",
    TRX: "TRON spot",
    AVAX: "Avalanche spot",
    LINK: "Chainlink spot"
  };

  return labelMap[quote.label] ?? "Live market";
}

function formatSourceLabel(event: NormalizedEvent) {
  if (event.source === "x") {
    return event.authors?.[0] ?? "x";
  }

  if (event.source === "forex-factory") {
    return "Forex Factory";
  }

  return event.source.replace(/-/g, " ");
}

function formatAlertSource(source: string) {
  if (source === "x") return "X";
  if (source === "forex-factory") return "Forex";
  return source.replace(/-/g, " ");
}

function getCalendarImpactLabel(event: Pick<NormalizedEvent, "importance" | "tags">) {
  if (event.tags?.includes("high") || event.importance === "critical") {
    return "Red";
  }

  if (event.tags?.includes("medium") || event.importance === "high") {
    return "Orange";
  }

  return "Yellow";
}

function getCalendarCurrency(event: NormalizedEvent) {
  if (typeof event.raw === "object" && event.raw !== null && "country" in event.raw) {
    const value = (event.raw as { country?: unknown }).country;
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }

  return event.countries[0] ?? "--";
}

function getCalendarEventDescription(event: NormalizedEvent) {
  const base = event.body?.trim();

  if (base && base.length > 0) {
    return base;
  }

  if (typeof event.raw === "object" && event.raw !== null) {
    const raw = event.raw as {
      forecast?: unknown;
      previous?: unknown;
      country?: unknown;
    };

    const parts = [
      typeof raw.country === "string" ? raw.country : null,
      typeof raw.forecast === "string" && raw.forecast.length > 0
        ? `forecast ${raw.forecast}`
        : null,
      typeof raw.previous === "string" && raw.previous.length > 0
        ? `previous ${raw.previous}`
        : null
    ].filter(Boolean);

    if (parts.length > 0) {
      return parts.join(" | ");
    }
  }

  return event.countries.join(" / ") || "Macro event";
}

function formatCalendarStatus(occurredAt: string, now: number) {
  const diffMs = new Date(occurredAt).getTime() - now;
  if (diffMs <= 0) {
    return "live data out";
  }

  if (diffMs <= 15 * 60 * 1000) {
    return "due very soon";
  }

  if (diffMs <= 60 * 60 * 1000) {
    return "up next";
  }

  return "scheduled";
}

function groupCalendarEvents(events: NormalizedEvent[]) {
  const sections = new Map<string, { key: string; label: string; events: NormalizedEvent[] }>();

  for (const event of events) {
    const date = new Date(event.occurredAt);
    const key = date.toISOString().slice(0, 10);
    const existing = sections.get(key);

    if (existing) {
      existing.events.push(event);
      continue;
    }

    sections.set(key, {
      key,
      label: formatCalendarSectionLabel(date),
      events: [event]
    });
  }

  return [...sections.values()];
}

function formatCalendarSectionLabel(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).format(value);
}

function getCalendarWeekLabel(start: Date, end: Date) {
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();

  if (sameMonth) {
    return `${new Intl.DateTimeFormat("en-US", {
      month: "long"
    }).format(start)} ${start.getDate()}-${end.getDate()}, ${start.getFullYear()}`;
  }

  return `${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric"
  }).format(start)} - ${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(end)}`;
}

function getTradingWeekRange(now: number) {
  const current = new Date(now);
  const day = current.getDay();
  const mondayOffset = day === 0 ? 1 : day === 6 ? 2 : 1 - day;

  const start = new Date(current);
  start.setHours(0, 0, 0, 0);
  start.setDate(current.getDate() + mondayOffset);

  const end = new Date(start);
  end.setDate(start.getDate() + 4);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}

function getCalendarBuckets(events: NormalizedEvent[], now: number) {
  const todayKey = new Date(now).toISOString().slice(0, 10);

  const today = events.filter(
    (event) => new Date(event.occurredAt).toISOString().slice(0, 10) === todayKey
  );
  const upcoming = events.filter((event) => new Date(event.occurredAt).getTime() > now);
  const released = events.filter((event) => new Date(event.occurredAt).getTime() <= now);

  return [
    { key: "today", label: "Today", events: today },
    { key: "up-next", label: "Up Next", events: upcoming.filter((event) => !today.includes(event)) },
    { key: "released", label: "Released", events: released.filter((event) => !today.includes(event)) }
  ];
}

function isUrgentJustInCandidate(event: NormalizedEvent, now: number) {
  const ageMs = now - new Date(event.occurredAt).getTime();
  const freshEnough =
    event.importance === "critical"
      ? ageMs <= 6 * 60 * 60 * 1000
      : ageMs <= 3 * 60 * 60 * 1000;
  const important =
    event.importance === "critical" ||
    (event.importance === "high" &&
      (event.sourceType === "social" ||
        event.sourceType === "newswire" ||
        event.sourceType === "government"));

  return freshEnough && important;
}

function rankJustInGroup(group: GroupedEvent, now: number) {
  const event = group.primary;
  const ageMs = Math.max(now - new Date(event.occurredAt).getTime(), 0);
  const freshnessScore = Math.max(0, 6 * 60 * 60 * 1000 - ageMs) / 60_000;
  const importanceScore =
    event.importance === "critical"
      ? 400
      : event.importance === "high"
        ? 250
        : event.importance === "medium"
          ? 100
          : 0;
  const sourceScore =
    event.sourceType === "social"
      ? 90
      : event.sourceType === "newswire"
        ? 70
        : event.sourceType === "government"
          ? 55
          : 20;
  const relatedScore = Math.min(group.relatedCount, 5) * 10;

  return importanceScore + sourceScore + relatedScore + freshnessScore;
}

function isDuplicateJustInGroup(group: GroupedEvent, seen: GroupedEvent[]) {
  const current = normalizeHeadlineKey(group.primary.title);

  return seen.some((item) => {
    const existing = normalizeHeadlineKey(item.primary.title);
    if (current === existing) {
      return true;
    }

    if (group.primary.url && item.primary.url && group.primary.url === item.primary.url) {
      return true;
    }

    const currentSymbols = new Set(group.primary.symbols);
    const sharedSymbol = item.primary.symbols.some((symbol) => currentSymbols.has(symbol));

    return sharedSymbol && (current.includes(existing) || existing.includes(current));
  });
}

function normalizeHeadlineKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textMentionsSymbol(event: NormalizedEvent, symbol: string) {
  const text = `${event.title} ${event.body ?? ""}`.toUpperCase();
  const aliases: Record<string, string[]> = {
    NVDA: ["NVDA", "NVIDIA"],
    AAPL: ["AAPL", "APPLE"],
    MSFT: ["MSFT", "MICROSOFT"],
    AMZN: ["AMZN", "AMAZON"],
    META: ["META", "FACEBOOK"],
    GOOGL: ["GOOGL", "GOOG", "GOOGLE", "ALPHABET"],
    TSLA: ["TSLA", "TESLA"],
    AMD: ["AMD", "ADVANCED MICRO"],
    NFLX: ["NFLX", "NETFLIX"]
  };

  return (aliases[symbol] ?? [symbol]).some((alias) => text.includes(alias));
}

function matchesMarketEvent(event: NormalizedEvent, label: string) {
  const config = CORE_MARKET_CONFIG[label];
  if (!config) {
    return false;
  }

  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();
  const symbolMatch =
    event.symbols.some((symbol) => config.symbols.includes(symbol)) ||
    config.symbols.some((symbol) => text.includes(symbol.toLowerCase()));
  const keywordMatch = config.keywords.some((keyword) => text.includes(keyword));
  const countryMatch = config.countries?.some((country) => event.countries.includes(country)) ?? false;

  return symbolMatch || keywordMatch || countryMatch;
}

function getAffectedMarketLabels(event: NormalizedEvent) {
  return CORE_MARKET_ORDER.filter((label) => matchesMarketEvent(event, label));
}

function getMarketMoveAnalysis(
  label: string,
  quote: MarketQuote | undefined,
  relatedNews: NormalizedEvent[]
) {
  if (!quote) {
    return "Waiting on live market quote.";
  }

  const sourceContext = quote.note?.toLowerCase().includes("proxy")
    ? "using proxy pricing"
    : "using direct market pricing";
  const latestHeadline = relatedNews[0];
  const moveSize = Math.abs(quote.changePercent);
  const direction = quote.change >= 0 ? "up" : "down";

  if (latestHeadline && moveSize >= 0.6) {
    return `${sourceContext}; ${direction} move with likely catalyst from ${formatSourceLabel(latestHeadline)}.`;
  }

  if (latestHeadline) {
    return `${sourceContext}; headline match is present, but the move is still modest.`;
  }

  if (moveSize >= 1.2) {
    return `${sourceContext}; notable ${direction} move with no clear catalyst in feed yet.`;
  }

  if (label === "VIX") {
    return `${sourceContext}; use this as a live risk pulse for the broad tape.`;
  }

  return `${sourceContext}; no obvious catalyst in the current feed.`;
}

function getMarketUrgencyScore(
  label: string,
  quote: MarketQuote | undefined,
  relatedNews: NormalizedEvent[],
  flashingMarkets: string[]
) {
  const flashScore = flashingMarkets.includes(label) ? 1000 : 0;
  const moveScore = Math.min(Math.abs(quote?.changePercent ?? 0) * 40, 180);
  const headlineScore = relatedNews.reduce((total, event, index) => {
    const importance =
      event.importance === "critical" ? 120 : event.importance === "high" ? 75 : 30;
    return total + Math.max(importance - index * 15, 0);
  }, 0);

  return flashScore + moveScore + headlineScore;
}

function playAlertTone(kind: "macro" | "geo" | "headline" | "x") {
  if (typeof window === "undefined") {
    return;
  }

  const AudioCtx =
    window.AudioContext ||
    ("webkitAudioContext" in window
      ? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined);

  if (!AudioCtx) {
    return;
  }

  const context = new AudioCtx();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;
  const profile =
    kind === "macro"
      ? { frequency: 740, duration: 0.16, second: 880 }
      : kind === "geo"
        ? { frequency: 420, duration: 0.24, second: 320 }
        : kind === "x"
          ? { frequency: 660, duration: 0.12, second: 760 }
          : { frequency: 560, duration: 0.14, second: 680 };

  oscillator.type = kind === "geo" ? "triangle" : "sine";
  oscillator.frequency.setValueAtTime(profile.frequency, now);
  oscillator.frequency.linearRampToValueAtTime(profile.second, now + profile.duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + profile.duration);

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + profile.duration);

  window.setTimeout(() => {
    void context.close().catch(() => undefined);
  }, Math.ceil(profile.duration * 1000) + 120);
}

function groupEvents(events: NormalizedEvent[]) {
  const groups: GroupedEvent[] = [];
  const consumedKeys = new Map<string, number>();

  for (const event of events) {
    const key = buildStoryKey(event);
    const existingIndex = consumedKeys.get(key);

    if (existingIndex === undefined) {
      groups.push({
        primary: event,
        relatedCount: 1
      });
      consumedKeys.set(key, groups.length - 1);
      continue;
    }

    groups[existingIndex] = {
      primary: groups[existingIndex].primary,
      relatedCount: groups[existingIndex].relatedCount + 1
    };
  }

  return groups;
}

function buildStoryKey(event: NormalizedEvent) {
  const normalizedTitle = normalizeHeadline(event.title);
  const leadingWords = normalizedTitle.split(" ").slice(0, 10).join(" ");
  const leadingSymbols = [...event.symbols].sort().join("-");

  return `${event.eventType}:${leadingSymbols}:${leadingWords}`;
}

function normalizeHeadline(value: string) {
  return value
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(update|live|breaking|report|reports|reported)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesFilter(event: NormalizedEvent, filter: FeedFilter) {
  if (filter === "all") {
    return true;
  }

  if (filter === "macro") {
    return event.sourceType === "macro" || event.source === "forex-factory";
  }

  if (filter === "stocks") {
    return event.symbols.some((symbol) => TOP_STOCK_SYMBOLS.includes(symbol));
  }

  if (filter === "x") {
    return event.source === "x";
  }

  if (filter === "newswires") {
    return event.sourceType === "newswire";
  }

  return true;
}

function matchesCryptoEvent(event: NormalizedEvent, symbol?: string) {
  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();
  const eventSymbols = event.symbols.map((item) => item.toUpperCase());
  const symbolUpper = symbol?.toUpperCase();

  const cryptoKeywords = [
    "bitcoin",
    "btc",
    "ethereum",
    "eth",
    "solana",
    "sol",
    "xrp",
    "bnb",
    "dogecoin",
    "doge",
    "cardano",
    "ada",
    "tron",
    "trx",
    "avalanche",
    "avax",
    "chainlink",
    "link",
    "crypto",
    "cryptocurrency",
    "stablecoin",
    "coinbase",
    "binance",
    "token",
    "blockchain"
  ];

  if (symbolUpper && eventSymbols.includes(symbolUpper)) {
    return true;
  }

  if (symbolUpper && text.includes(symbolUpper.toLowerCase())) {
    return true;
  }

  return cryptoKeywords.some((keyword) => text.includes(keyword));
}

function isResearchStackEvent(event: NormalizedEvent) {
  const source = event.source.toLowerCase();
  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();

  return (
    event.sourceType === "government" ||
    source.includes("fed") ||
    source.includes("federal") ||
    source.includes("sec") ||
    source.includes("treasury") ||
    source.includes("dod") ||
    source.includes("defense") ||
    source.includes("nasdaq") ||
    source.includes("cnbc") ||
    source.includes("cnn") ||
    source.includes("fox") ||
    text.includes("10-k") ||
    text.includes("10-q") ||
    text.includes("filing") ||
    text.includes("auction") ||
    text.includes("treasury") ||
    text.includes("fomc") ||
    text.includes("federal reserve")
  );
}

function isGeoPoliticalEvent(event: NormalizedEvent) {
  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();

  return (
    text.includes("trump") ||
    text.includes("iran") ||
    text.includes("israel") ||
    text.includes("ukraine") ||
    text.includes("russia") ||
    text.includes("china") ||
    text.includes("taiwan") ||
    text.includes("gaza") ||
    text.includes("hormuz") ||
    text.includes("strait") ||
    text.includes("shipping lane") ||
    text.includes("shipping route") ||
    text.includes("tanker") ||
    text.includes("maritime") ||
    text.includes("missile") ||
    text.includes("drone strike") ||
    text.includes("air strike") ||
    text.includes("military") ||
    text.includes("defense") ||
    text.includes("pentagon") ||
    text.includes("nato") ||
    text.includes("sanctions") ||
    text.includes("troops") ||
    text.includes("ceasefire") ||
    event.source.includes("dod") ||
    event.source.includes("defense")
  );
}

function getFilterLabel(filter: FeedFilter) {
  if (filter === "all") return "All";
  if (filter === "macro") return "Macro";
  if (filter === "stocks") return "Stocks";
  if (filter === "x") return "X";
  return "Newswire";
}

function getStockMoveAnalysis(quote: MarketQuote | undefined, relatedNews: NormalizedEvent[]) {
  if (!quote) {
    return "Quote is still loading. Keep this on watch until the quote feed returns.";
  }

  const direction = quote.change >= 0 ? "up" : "down";
  const moveSize = Math.abs(quote.changePercent);
  const latestHeadline = relatedNews[0];

  if (latestHeadline && moveSize >= 1.5) {
    return `Fast ${direction} move with a matching headline. First suspect catalyst: ${latestHeadline.source}.`;
  }

  if (latestHeadline) {
    return `Matching news is present, but the move is still modest. Watch for follow-through.`;
  }

  if (moveSize >= 1.5) {
    return `Fast ${direction} move with no matching headline yet. Treat it as unexplained until a catalyst appears.`;
  }

  return "No urgent move or fresh matching catalyst in the current feed.";
}

function getCryptoMoveAnalysis(quote: MarketQuote | undefined, relatedNews: NormalizedEvent[]) {
  if (!quote) {
    return "Crypto quote is still loading. Keep this on watch until the feed returns.";
  }

  const direction = quote.change >= 0 ? "up" : "down";
  const moveSize = Math.abs(quote.changePercent);
  const latestHeadline = relatedNews[0];

  if (latestHeadline && moveSize >= 2.5) {
    return `Fast crypto ${direction} move with a matching headline. First suspect catalyst: ${latestHeadline.source}.`;
  }

  if (latestHeadline) {
    return "Crypto headline overlap is present. Watch whether the move follows through or fades.";
  }

  if (moveSize >= 3) {
    return `Sharp crypto ${direction} move with no clean headline match yet. Treat it as momentum until a catalyst shows up.`;
  }

  return "No urgent crypto catalyst in the current feed.";
}

function getResearchStackLabel(event: NormalizedEvent) {
  const source = event.source.toLowerCase();

  if (source.includes("fed") || source.includes("federal")) return "Federal Reserve";
  if (source.includes("sec")) return "SEC / EDGAR";
  if (source.includes("treasury")) return "Treasury";
  if (source.includes("dod") || source.includes("defense")) return "Defense";
  if (source.includes("nasdaq")) return "Nasdaq";
  if (source.includes("cnbc")) return "CNBC";
  if (source.includes("cnn")) return "CNN Markets";
  if (source.includes("foxbusiness")) return "Fox Business";
  if (source.includes("fox")) return "Fox News";
  return formatSourceLabel(event);
}

function getResearchStackCategoryLabel(category: string) {
  if (category === "macro") return "Macro";
  if (category === "geo") return "Geo";
  if (category === "policy") return "Policy";
  if (category === "filings") return "Filings";
  return "Market";
}

function getResearchStackAnalysis(event: NormalizedEvent) {
  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();

  if (
    text.includes("trump") ||
    text.includes("truth social") ||
    text.includes("white house") ||
    text.includes("executive order") ||
    text.includes("tariff") ||
    text.includes("tariffs") ||
    text.includes("trade policy")
  ) {
    return "Policy signal. Cross-check SPX, QQQ, VIX, crude, and dollar-sensitive trades.";
  }

  if (
    text.includes("hormuz") ||
    text.includes("strait") ||
    text.includes("shipping lane") ||
    text.includes("tanker") ||
    text.includes("iran") ||
    text.includes("sanctions")
  ) {
    return "Geo risk signal. Cross-check crude, gold, and VIX for spillover.";
  }

  if (
    text.includes("fomc") ||
    text.includes("fed") ||
    text.includes("treasury") ||
    text.includes("auction") ||
    text.includes("yield") ||
    text.includes("inflation") ||
    text.includes("cpi") ||
    text.includes("pce")
  ) {
    return "Macro and rates signal. Cross-check yields, DXY, ES, QQQ, and gold.";
  }

  if (
    text.includes("10-k") ||
    text.includes("10-q") ||
    text.includes("filing") ||
    text.includes("guidance") ||
    text.includes("buyback")
  ) {
    return "Primary company disclosure. Good cross-check for single-stock catalysts and positioning.";
  }

  if (
    text.includes("nvidia") ||
    text.includes("nvda") ||
    text.includes("ai") ||
    text.includes("chip") ||
    text.includes("semiconductor")
  ) {
    return "Tech leadership signal. Cross-check NVDA, QQQ, and the semi complex.";
  }

  if (isGeoPoliticalEvent(event)) {
    return "Defense or geopolitical headline. Watch oil, gold, and the broad risk tape.";
  }

  if (event.symbols.length > 0) {
    return `Cross-check this against ${event.symbols.join(", ")} for immediate market reaction.`;
  }

  return "Useful primary-source context. Keep it as a cross-check against the tape and headline flow.";
}

function getResearchStackCategory(event: NormalizedEvent) {
  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();

  if (
    text.includes("trump") ||
    text.includes("truth social") ||
    text.includes("white house") ||
    text.includes("executive order") ||
    text.includes("tariff") ||
    text.includes("tariffs") ||
    text.includes("trade policy")
  ) {
    return "policy";
  }

  if (
    text.includes("hormuz") ||
    text.includes("strait") ||
    text.includes("shipping lane") ||
    text.includes("shipping route") ||
    text.includes("tanker") ||
    text.includes("maritime") ||
    text.includes("iran") ||
    text.includes("sanctions") ||
    isGeoPoliticalEvent(event)
  ) {
    return "geo";
  }

  if (
    text.includes("10-k") ||
    text.includes("10-q") ||
    text.includes("filing") ||
    text.includes("guidance") ||
    text.includes("buyback") ||
    text.includes("earnings")
  ) {
    return "filings";
  }

  return "macro";
}

function buildResearchStackBuckets(events: NormalizedEvent[], now: number) {
  const ranked = events
    .filter((event) => isResearchStackEvent(event))
    .sort((left, right) => getResearchStackScore(right, now) - getResearchStackScore(left, now));

  const bucketDefs = [
    { key: "macro", label: "Macro / Rates" },
    { key: "geo", label: "Geo Risk" },
    { key: "policy", label: "Trump / Policy" },
    { key: "filings", label: "Filings / Companies" }
  ] as const;

  return bucketDefs.map((bucket) => ({
    ...bucket,
    items: ranked
      .filter((event) => getResearchStackCategory(event) === bucket.key)
      .slice(0, 3)
  }));
}

function getResearchStackScore(event: NormalizedEvent, now: number) {
  const text = `${event.title} ${event.body ?? ""}`.toLowerCase();
  const source = event.source.toLowerCase();
  const ageMinutes = Math.max(0, (now - new Date(event.occurredAt).getTime()) / 60_000);
  const freshnessScore = Math.max(0, 180 - ageMinutes);
  const importanceScore =
    event.importance === "critical" ? 260 : event.importance === "high" ? 180 : 90;

  let relevanceScore = 0;

  if (
    text.includes("trump") ||
    text.includes("truth social") ||
    text.includes("white house") ||
    text.includes("executive order") ||
    text.includes("tariff") ||
    text.includes("trade policy") ||
    text.includes("president")
  ) {
    relevanceScore += 190;
  }

  if (
    text.includes("hormuz") ||
    text.includes("strait") ||
    text.includes("shipping lane") ||
    text.includes("tanker") ||
    text.includes("iran") ||
    text.includes("sanctions")
  ) {
    relevanceScore += 180;
  }

  if (
    text.includes("fomc") ||
    text.includes("federal reserve") ||
    text.includes("fed") ||
    text.includes("treasury") ||
    text.includes("auction") ||
    text.includes("yield") ||
    text.includes("inflation") ||
    text.includes("cpi") ||
    text.includes("pce") ||
    text.includes("payroll")
  ) {
    relevanceScore += 150;
  }

  if (
    text.includes("10-k") ||
    text.includes("10-q") ||
    text.includes("filing") ||
    text.includes("guidance") ||
    text.includes("buyback") ||
    text.includes("earnings")
  ) {
    relevanceScore += 120;
  }

  if (
    text.includes("nvidia") ||
    text.includes("nvda") ||
    text.includes("chip") ||
    text.includes("semiconductor") ||
    text.includes("ai")
  ) {
    relevanceScore += 100;
  }

  const sourceScore =
    source.includes("fed") ||
    source.includes("federal") ||
    source.includes("treasury") ||
    source.includes("sec") ||
    source.includes("dod") ||
    source.includes("defense")
      ? 70
      : source.includes("foxbusiness")
        ? 62
      : source.includes("fox")
        ? 54
      : source.includes("reuters") || source.includes("axios") || source.includes("npr")
        ? 58
      : source.includes("nasdaq")
        ? 45
        : 20;

  let foxRelevanceBoost = 0;
  if (
    source.includes("fox") &&
    (
      text.includes("trump") ||
      text.includes("white house") ||
      text.includes("executive order") ||
      text.includes("tariff") ||
      text.includes("trade policy") ||
      text.includes("hormuz") ||
      text.includes("strait") ||
      text.includes("iran") ||
      text.includes("sanctions") ||
      text.includes("oil") ||
      text.includes("crude") ||
      text.includes("market")
    )
  ) {
    foxRelevanceBoost = 65;
  }

  const symbolScore = Math.min(event.symbols.length * 14, 42);

  return importanceScore + freshnessScore + relevanceScore + sourceScore + foxRelevanceBoost + symbolScore;
}

function getMarketLensTags(
  label: string,
  relatedNews: NormalizedEvent[],
  sourceDeskEvents: NormalizedEvent[]
) {
  const tags = new Set<string>();
  const text = [...relatedNews, ...sourceDeskEvents]
    .map((event) => `${event.title} ${event.body ?? ""}`.toLowerCase())
    .join(" ");

  if (label === "XAUUSD") {
    tags.add("Gold");
    tags.add("Rates");
    tags.add("Risk");
  }

  if (label === "Light Crude Oil Futures (CL1!)") {
    tags.add("Oil");
    tags.add("Geo");
    tags.add("Supply");
  }

  if (label === "Nasdaq 100 E-mini Futures" || label === "QQQ") {
    tags.add("Tech");
    tags.add("Growth");
  }

  if (label === "S&P 500 E-mini Futures (ES1!)" || label === "SPX") {
    tags.add("Index");
    tags.add("Risk");
    tags.add("Macro");
  }

  if (label === "VIX") {
    tags.add("Vol");
    tags.add("Risk");
    tags.add("Hedge");
  }

  if (
    text.includes("fed") ||
    text.includes("fomc") ||
    text.includes("yield") ||
    text.includes("treasury") ||
    text.includes("cpi") ||
    text.includes("pce")
  ) {
    tags.add("Rates");
  }

  if (
    text.includes("hormuz") ||
    text.includes("iran") ||
    text.includes("sanctions") ||
    text.includes("military") ||
    text.includes("shipping lane")
  ) {
    tags.add("Geo");
  }

  if (
    text.includes("nvidia") ||
    text.includes("ai") ||
    text.includes("chip") ||
    text.includes("semiconductor")
  ) {
    tags.add("Tech");
  }

  if (
    text.includes("trump") ||
    text.includes("white house") ||
    text.includes("executive order") ||
    text.includes("tariff")
  ) {
    tags.add("Policy");
  }

  return Array.from(tags).slice(0, 5);
}

function formatQuoteFreshness(checkedAt: number | null, now: number) {
  if (!checkedAt) {
    return "Checking now";
  }

  const ageMs = Math.max(0, now - checkedAt);
  const ageSeconds = Math.round(ageMs / 1000);

  if (ageSeconds >= 180) {
    const ageMinutes = Math.round(ageSeconds / 60);
    return `STALE • ${ageMinutes}m old`;
  }

  if (ageSeconds < 60) {
    return `Updated ${ageSeconds}s ago`;
  }

  const ageMinutes = Math.round(ageSeconds / 60);
  if (ageMinutes < 60) {
    return `Updated ${ageMinutes}m ago`;
  }

  const ageHours = (ageMinutes / 60).toFixed(1);
  return `Updated ${ageHours}h ago`;
}

function getQuoteFreshnessClass(checkedAt: number | null, now: number) {
  if (!checkedAt) return "is-aging";

  const ageMs = Math.max(0, now - checkedAt);
  const ageSeconds = Math.round(ageMs / 1000);

  if (ageSeconds >= 180) return "is-stale";
  if (ageSeconds >= 90) return "is-aging";
  return "is-fresh";
}

function getTimerUrgencyClass(occurredAt: string, now: number) {
  const diffMs = new Date(occurredAt).getTime() - now;

  if (diffMs <= 5 * 60 * 1000) return "timer-hot";
  if (diffMs <= 15 * 60 * 1000) return "timer-warm";
  if (diffMs <= 60 * 60 * 1000) return "timer-watch";
  return "timer-calm";
}

function isDullerPastItem(event: NormalizedEvent, now: number) {
  const occurredAt = new Date(event.occurredAt).getTime();
  if (event.sourceType === "macro") {
    return occurredAt <= now;
  }

  return occurredAt < now - 30 * 60 * 1000;
}

function getUrgencyClass(occurredAt: string, now: number) {
  const remainingMs = new Date(occurredAt).getTime() - now;

  if (remainingMs <= 5 * 60 * 1000) {
    return "urgency-now";
  }

  if (remainingMs <= 15 * 60 * 1000) {
    return "urgency-soon";
  }

  if (remainingMs <= 60 * 60 * 1000) {
    return "urgency-watch";
  }

  return "";
}
