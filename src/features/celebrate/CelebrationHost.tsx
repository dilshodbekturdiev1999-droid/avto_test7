import { lazy, Suspense, useEffect, useState } from 'react';
import { useT } from '@/hooks/useT';
import { onCelebrate, type CelebrationRequest } from './celebrate';

// The scene code is downloaded only when one of these moments actually comes.
const ResultStage = lazy(() => import('./stage/ResultStage'));

/** Mounted once at the app root; shows the exam-day and all-lessons moments over the app. */
export function CelebrationHost() {
  const [req, setReq] = useState<CelebrationRequest | null>(null);
  const t = useT();
  useEffect(() => onCelebrate(setReq), []);
  if (!req) return null;
  const close = () => setReq(null);
  const action = [{ label: t('Давом этиш', 'Продолжить'), onClick: close }];
  return (
    <Suspense fallback={null}>
      {req.kind === 'examday' ? (
        <ResultStage overlay kind="examday" big={t('Омад!', 'Удачи!')} title={t('Бугун имтиҳон куни', 'Сегодня экзамен')} actions={action} />
      ) : (
        <ResultStage overlay kind="passed" value={100} title={t('Барча дарслар тугади', 'Все уроки пройдены')} actions={action} />
      )}
    </Suspense>
  );
}
