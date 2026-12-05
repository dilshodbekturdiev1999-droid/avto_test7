import type { TariffId } from './pendingTariff';

// Keep in sync with supabase/functions/_shared/multicard.ts TARIFFS --
// that file is the source of truth for the actual amount charged; this is
// only for display before the invoice is created.
export const TARIFF_DISPLAY: Record<TariffId, { priceSum: number; durationDays: number }> = {
  standard: { priceSum: 45_000, durationDays: 14 },
  pro: { priceSum: 70_000, durationDays: 30 },
};

/** Tariff name for the badge / home card (uz text goes through t(), so Latin and Russian follow). */
export function tariffLabel(id: string, t: (uz: string, ru: string) => string): string {
  const names: Record<string, [string, string]> = { standard: ['Стандарт', 'Стандарт'], pro: ['Про', 'Про'], max: ['Макс', 'Макс'] };
  const n = names[id];
  return n ? t(n[0], n[1]) : id;
}

/** The tariff's period as its name on the checkout cards ("2 weeks", "1 month"). */
export function tariffPeriod(id: TariffId, t: (uz: string, ru: string) => string): string {
  return id === 'standard' ? t('2 ҳафта', '2 недели') : t('1 ой', '1 месяц');
}
