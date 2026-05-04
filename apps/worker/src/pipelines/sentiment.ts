import type { NormalizedEvent, SentimentAssessment } from "@market-news-bot/shared";

export async function assessEventSentiment(
  event: NormalizedEvent
): Promise<SentimentAssessment> {
  const lowerText = `${event.title} ${event.body ?? ""}`.toLowerCase();

  const tariffSignal = lowerText.includes("tariff");
  const oilSignal = lowerText.includes("oil") || lowerText.includes("iran");

  const themes = [
    tariffSignal ? "trade-policy" : null,
    oilSignal ? "energy-geopolitics" : null
  ].filter(Boolean) as string[];

  const impactedAssets = [
    tariffSignal ? "USD/CNH" : null,
    tariffSignal ? "industrials" : null,
    oilSignal ? "CL" : null,
    oilSignal ? "defense" : null
  ].filter(Boolean) as string[];

  return {
    eventId: event.id,
    sentiment: tariffSignal || oilSignal ? "mixed" : "neutral",
    themes,
    impactedAssets,
    rationale:
      "This starter assessment is rule-based. Replace it with an OpenAI-backed classifier once live feeds are connected.",
    confidence: tariffSignal || oilSignal ? 0.62 : 0.35
  };
}
