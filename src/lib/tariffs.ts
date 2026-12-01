import type { TariffId } from './pendingTariff';

// Keep in sync with supabase/functions/_shared/multicard.ts TARIFFS --
// that file is the source of truth for the actual amount charged; this is
// only for display before the invoice is created.
export const TARIFF_DISPLAY: Record<TariffId, { name: string; priceSum: number; durationDays: number }> = {
  standard: { name: '2 недели', priceSum: 45_000, durationDays: 14 },
  pro: { name: 'Месяц', priceSum: 70_000, durationDays: 30 },
};
