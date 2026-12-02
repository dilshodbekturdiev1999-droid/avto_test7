import { Clock, MapPin, Navigation, Phone, Send } from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { useT } from '@/hooks/useT';
import { useTestLang } from '@/hooks/useTestLang';
import { BRANCHES, branchGoogleUrl } from '@/features/centers/branches';

// «Бизнинг филиаллар»: our own branches with map buttons and hours.
const BranchesPage = () => {
  const t = useT();
  const [lang] = useTestLang();
  const ru = lang === 'ru';
  return (
    <PageShell title={t('Филиалларимиз', 'Наши филиалы')}>
      <p className="mb-4 px-1 text-[15px]" style={{ color: 'var(--sa-muted)' }}>
        {t('Мактабимиз филиалларида ўқиш ва имтиҳонга тайёрланиш мумкин.', 'В наших филиалах можно учиться и готовиться к экзамену.')}
      </p>
      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        {BRANCHES.map((b) => (
          <section key={b.id} className="sa-card flex flex-col gap-3.5 p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'var(--sa-blue-soft)', color: 'var(--sa-blue)' }}>
                <MapPin className="h-5 w-5" />
              </span>
              <h2 className="sa-disp text-xl font-bold leading-tight">{ru ? b.nameRu : b.name}</h2>
            </div>
            <p className="flex gap-2.5 text-[15px]">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--sa-muted)' }} />
              {ru ? b.addressRu : b.address}
            </p>
            {b.hours && (
              <p className="flex gap-2.5 text-[15px]">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--sa-muted)' }} />
                {b.hours}
              </p>
            )}
            {b.phone && (
              <a href={`tel:${b.phone.replace(/\s/g, '')}`} className="flex gap-2.5 text-[15px] font-semibold" style={{ color: 'var(--sa-blue)' }}>
                <Phone className="mt-0.5 h-4 w-4 shrink-0" />
                {b.phone}
              </a>
            )}
            <div className="mt-1 grid grid-cols-3 gap-2">
              <a href={b.yandexUrl} target="_blank" rel="noopener noreferrer" className="sa-btn ghost sm">
                <Navigation className="!h-4 !w-4" style={{ color: 'var(--sa-bad)' }} />Yandex
              </a>
              <a href={branchGoogleUrl(b)} target="_blank" rel="noopener noreferrer" className="sa-btn ghost sm">
                <Navigation className="!h-4 !w-4" style={{ color: 'var(--sa-blue)' }} />Google
              </a>
              <a href={b.gisUrl} target="_blank" rel="noopener noreferrer" className="sa-btn ghost sm">
                <Send className="!h-4 !w-4" style={{ color: 'var(--sa-ok)' }} />2GIS
              </a>
            </div>
          </section>
        ))}
      </div>
    </PageShell>
  );
};

export default BranchesPage;
