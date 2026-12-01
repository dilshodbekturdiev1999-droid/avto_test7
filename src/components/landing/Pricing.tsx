import { Check, X, Sparkles, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { LandingDict } from '@/lib/i18n';
import { SectionHeading } from './SectionHeading';
import { Reveal } from './Reveal';
import { TARIFF_IDS, type TariffId } from '@/lib/pendingTariff';

export function Pricing({ t, onSelect, onTrial }: { t: LandingDict; onSelect: (tariff: TariffId) => void; onTrial?: () => void }) {
  // First card = the 7-day trial (no payment), then the two paid plans.
  const cards = [
    { ...t.pricing.trial, highlight: false as boolean | undefined, trial: true },
    ...t.pricing.plans.map((p) => ({ ...p, trial: false })),
  ];
  return (
    <section className="py-24 px-4">
      <div className="max-w-6xl mx-auto">
        <SectionHeading eyebrow="Pricing" title={t.pricing.title} subtitle={t.pricing.subtitle} />

        <Reveal className="flex justify-center mb-12">
          <div className="inline-flex items-center gap-2 rounded-full bg-success/12 text-success px-4 py-2 text-sm font-bold">
            <Sparkles className="w-4 h-4" />
            {t.pricing.freeBadge}
          </div>
        </Reveal>

        <div className="grid sm:grid-cols-3 gap-4 items-stretch max-w-5xl mx-auto">
          {cards.map((plan, i) => (
            <Reveal key={i} delay={i * 70}>
              <div
                className={cn(
                  'rounded-3xl p-6 flex flex-col h-full relative overflow-hidden glass-card',
                  plan.highlight && 'ring-2 ring-primary',
                )}
              >
                {/* fixed-height badge slot so every card's name/price line up */}
                <div className="relative h-6 mb-3">
                  {plan.highlight && (
                    <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-primary-foreground font-mono">
                      Popular
                    </span>
                  )}
                </div>
                <h3 className="relative text-xl font-bold text-foreground">{plan.name}</h3>
                <p className="relative text-sm text-muted-foreground mb-5 min-h-[2.5rem]">{plan.desc}</p>
                <p className="relative text-[2rem] font-bold text-foreground mb-6 leading-none font-display tracking-tight tabular-nums">
                  {plan.price}
                </p>
                <ul className="relative space-y-2.5 mb-6 flex-1">
                  {plan.features.map((f, fi) => (
                    <li key={fi} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                      <span className="mt-0.5 w-4 h-4 rounded-full bg-success/15 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 text-success" strokeWidth={3} />
                      </span>
                      {f}
                    </li>
                  ))}
                  {plan.excluded?.map((f, fi) => (
                    <li key={`x-${fi}`} className="flex items-start gap-2.5 text-sm text-muted-foreground/60">
                      <span className="mt-0.5 w-4 h-4 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                        <X className="w-3 h-3 text-destructive" strokeWidth={3} />
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  onClick={() => (plan.trial ? onTrial?.() : onSelect(TARIFF_IDS[i - 1] ?? 'standard'))}
                  variant={plan.highlight ? 'default' : 'outline'}
                  className={cn('relative w-full font-bold rounded-full', plan.highlight ? 'cta-primary' : 'bg-card border-border')}
                >
                  {plan.trial ? t.pricing.trial.cta : t.pricing.cta}
                </Button>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal className="flex items-start gap-2.5 text-sm text-muted-foreground mt-10 max-w-2xl mx-auto text-center justify-center">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <span>{t.pricing.onlineNote}</span>
        </Reveal>
      </div>
    </section>
  );
}
