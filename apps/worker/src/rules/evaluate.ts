import {
  importanceRank,
  type AlertDecision,
  type AlertRule,
  type NormalizedEvent
} from "@market-news-bot/shared";

export function evaluateRule(rule: AlertRule, event: NormalizedEvent): AlertDecision {
  const reasons: string[] = [];

  if (!rule.enabled) {
    return { ruleId: rule.id, matched: false, reasons: ["rule_disabled"] };
  }

  if (rule.watchAuthors?.length) {
    const authorMatched = event.authors?.some((author) =>
      rule.watchAuthors?.includes(author)
    );

    if (!authorMatched) {
      return { ruleId: rule.id, matched: false, reasons: ["author_miss"] };
    }

    reasons.push("author_match");
  }

  if (rule.watchSymbols?.length) {
    const symbolMatched = event.symbols.some((symbol) =>
      rule.watchSymbols?.includes(symbol)
    );

    if (!symbolMatched) {
      return { ruleId: rule.id, matched: false, reasons: ["symbol_miss"] };
    }

    reasons.push("symbol_match");
  }

  if (rule.minImportance) {
    const meetsImportance =
      importanceRank[event.importance] >= importanceRank[rule.minImportance];

    if (!meetsImportance) {
      return { ruleId: rule.id, matched: false, reasons: ["importance_miss"] };
    }

    reasons.push("importance_match");
  }

  if (rule.eventTypes?.length && !rule.eventTypes.includes(event.eventType)) {
    return { ruleId: rule.id, matched: false, reasons: ["event_type_miss"] };
  }

  if (rule.eventTypes?.length) {
    reasons.push("event_type_match");
  }

  return {
    ruleId: rule.id,
    matched: true,
    reasons
  };
}
