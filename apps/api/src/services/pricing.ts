import { currencyForCountry } from "@fastpace/shared";

const RATE_TTL_MS = 6 * 60 * 60 * 1000;

// Used only if live exchange rates can't be fetched.
const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  GHS: 15.5,
};

let rateCache: { fetchedAt: number; rates: Record<string, number> } | null = null;
let rateInFlight: Promise<Record<string, number>> | null = null;

async function fetchUsdRates(): Promise<Record<string, number>> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return FALLBACK_USD_RATES;
    const body = (await res.json()) as { rates?: Record<string, number> };
    if (!body.rates) return FALLBACK_USD_RATES;
    return { ...FALLBACK_USD_RATES, ...body.rates };
  } catch {
    return FALLBACK_USD_RATES;
  }
}

async function getUsdRates(): Promise<Record<string, number>> {
  if (rateCache && Date.now() - rateCache.fetchedAt < RATE_TTL_MS) return rateCache.rates;
  if (!rateInFlight) {
    rateInFlight = fetchUsdRates()
      .then((rates) => {
        rateCache = { fetchedAt: Date.now(), rates };
        return rates;
      })
      .finally(() => {
        rateInFlight = null;
      });
  }
  return rateInFlight;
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
  const rate = rates[target];
  if (!rate) return plan;

  const localWhole = Math.max(1, Math.round((plan.priceMinor / 100) * rate));
  return {
    ...plan,
    priceMinor: Math.round(localWhole * 100),
    currency: target,
  };
}

export async function localizePlansForCountry<T extends { priceMinor: number; currency: string }>(
  plans: T[],
  country: string | null | undefined,
): Promise<T[]> {
  const target = currencyForCountry(country);
  if (!plans.some((plan) => plan.currency.toUpperCase() !== target)) return plans;
  return Promise.all(plans.map((plan) => localizePlanForCountry(plan, country)));
}
