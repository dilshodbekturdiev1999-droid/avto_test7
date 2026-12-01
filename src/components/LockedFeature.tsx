import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { useT } from '@/hooks/useT';

// Shown instead of a paid-only screen (1200+, Avtodrom, Tournament) to students on the
// 7-day trial. One button leads to the tariffs.
export function LockedFeature({ title }: { title: string }) {
  const navigate = useNavigate();
  const t = useT();
  return (
    <PageShell title={title} onBack={() => navigate(-1)}>
      <div className="sa-card mx-auto max-w-md p-6 text-center">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: 'var(--sa-blue-soft)', color: 'var(--sa-blue)' }}>
          <Lock className="h-7 w-7" />
        </span>
        <p className="sa-disp mb-1.5 text-lg font-bold">{t('Бу бўлим тўлиқ доступда', 'Раздел доступен с полным доступом')}</p>
        <p className="mb-5 text-sm" style={{ color: 'var(--sa-muted)' }}>
          {t(
            'Синов даврида дарслар, маслаҳатлар ва якуний тест (20 савол) очиқ. Қолганлари тариф билан очилади.',
            'На пробном периоде открыты уроки, подсказки и итоговый тест (20 вопросов). Остальное открывается с тарифом.',
          )}
        </p>
        <button type="button" onClick={() => navigate('/checkout?tariff=pro')} className="sa-btn blue w-full">
          {t('Тарифлар', 'Тарифы')}
        </button>
      </div>
    </PageShell>
  );
}
