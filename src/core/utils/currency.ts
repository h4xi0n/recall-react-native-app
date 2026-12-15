const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  INR: '₹',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
};

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW']);

export function getCurrencyFractionDigits(currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

export function formatMinorCurrency(amountMinor: number, currency: string = 'USD'): string {
  const upper = currency.toUpperCase();
  const digits = getCurrencyFractionDigits(upper);
  const divisor = 10 ** digits;
  const isNegative = amountMinor < 0;
  const absMajor = Math.abs(amountMinor) / divisor;
  const formattedNumber = absMajor.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  const symbol = CURRENCY_SYMBOLS[upper] ?? `${upper} `;
  return `${isNegative ? '-' : ''}${symbol}${formattedNumber}`;
}

export function parseMajorToMinor(majorValue: string, currency: string = 'USD'): number | null {
  const cleaned = majorValue.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned) {
    return null;
  }
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  const digits = getCurrencyFractionDigits(currency);
  return Math.round(parsed * 10 ** digits);
}
