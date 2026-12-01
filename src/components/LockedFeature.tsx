import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { useT } from '@/hooks/useT';

// Shown instead of a paid-only screen (1200+, Avtodrom) to students on the
// 7-day trial. One button leads to the tariffs screen.
export function LockedFeature({ title }: { title: string }) {
  const navigate = useNavigate();
  const t = useT();
  return (
    <PageShell title={title} onBack={() => navigate(-1)}>
      <div className="max-w-md mx-auto w-card p-6 text-center">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Lock className="h-7 w-7" />
        </span>
        <p className="w-h2 text-foreground mb-1.5">{t('Бу бўлим тўлиқ доступда', 'Раздел доступен с полным доступом')}</p>
        <p className="text-sm text-muted-foreground mb-5">
          {t(
            'Синов даврида дарслар, маслаҳатлар ва якуний тест (20 савол) очиқ. Қолганлари тариф билан очилади.',
            'На пробном периоде открыты уроки, подсказки и итоговый тест (20 вопросов). Остальное открывается с тарифом.',
          )}
        </p>
        <button type="button" onClick={() => navigate('/tariffs')} className="btn-3d w-full h-12 text-base">
          {t('Тарифлар', 'Тарифы')}
        </button>
      </div>
    </PageShell>
  );
}
