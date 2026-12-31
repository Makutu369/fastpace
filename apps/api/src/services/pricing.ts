import { currencyForCountry } from "@fastpace/shared";

const RATE_TTL_MS = 6 * 60 * 60 * 1000;
const FALLBACK_TTL_MS = 5 * 60 * 1000;

// Used only if live exchange rates can't be fetched.
const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  GHS: 15.5,
};

// Only settled data is cached globally. Never share an in-flight Promise
// across requests: Cloudflare Workers rejects promises that settle in a
// different request than the one that created them.
let rateCache: { fetchedAt: number; ttlMs: number; rates: Record<string, number> } | null = null;

async function fetchUsdRates(): Promise<{ rates: Record<string, number>; ok: boolean }> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { rates: FALLBACK_USD_RATES, ok: false };
    const body = (await res.json()) as { rates?: Record<string, number> };
    if (!body.rates) return { rates: FALLBACK_USD_RATES, ok: false };
    return { rates: { ...FALLBACK_USD_RATES, ...body.rates }, ok: true };
  } catch {
    return { rates: FALLBACK_USD_RATES, ok: false };
  }
}

async function getUsdRates(): Promise<Record<string, number>> {
  if (rateCache && Date.now() - rateCache.fetchedAt < rateCache.ttlMs) return rateCache.rates;
  const { rates, ok } = await fetchUsdRates();
  rateCache = { fetchedAt: Date.now(), ttlMs: ok ? RATE_TTL_MS : FALLBACK_TTL_MS, rates };
  return rates;
}

function applyRate<T extends { priceMinor: number; currency: string }>(
  plan: T,
  target: string,
  rates: Record<string, number>,
): T {
  const base = plan.currency.toUpperCase();
  if (target === base) return plan;
  if (plan.priceMinor <= 0) return { ...plan, currency: target };
  if (base !== "USD") return plan;

  const rate = rates[target];
  if (!rate) return plan;

  const localWhole = Math.max(1, Math.round((plan.priceMinor / 100) * rate));
  return {
    ...plan,
    priceMinor: Math.round(localWhole * 100),
    currency: target,
  };
}

/**
 * Converts a USD plan into the country's display/checkout currency.
 * Ghana uses GHS (cedis); every other country stays in USD.
 */
export async function localizePlanForCountry<T extends { priceMinor: number; currency: string }>(
  plan: T,
  country: string | null | undefined,
): Promise<T> {
  const target = currencyForCountry(country);
  const base = plan.currency.toUpperCase();
  if (target === base) return plan;
  if (plan.priceMinor <= 0) return { ...plan, currency: target };
  if (base !== "USD") return plan;

  const rates = await getUsdRates();
  return applyRate(plan, target, rates);
}

export async function localizePlansForCountry<T extends { priceMinor: number; currency: string }>(
  plans: T[],
  country: string | null | undefined,
): Promise<T[]> {
  const target = currencyForCountry(country);
  if (!plans.some((plan) => plan.currency.toUpperCase() !== target)) return plans;
  const needsRates = plans.some(
    (plan) =>
      plan.priceMinor > 0 && plan.currency.toUpperCase() === "USD" && target !== "USD",
  );
  const rates = needsRates ? await getUsdRates() : FALLBACK_USD_RATES;
  return plans.map((plan) => applyRate(plan, target, rates));
}
