export const DEFAULT_CURRENCY = "USD";

/** Country code -> display/checkout currency. Only Ghana uses local cedis; everyone else uses USD. */
export function currencyForCountry(country: string | null | undefined): string {
  const code = country?.trim().toUpperCase();
  return code === "GH" ? "GHS" : DEFAULT_CURRENCY;
}

export function paystackCurrencyForCountry(country: string | null | undefined): string {
  return currencyForCountry(country);
}
