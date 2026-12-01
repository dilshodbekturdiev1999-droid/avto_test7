import { useNavigate } from 'react-router-dom';
import { Loader2, Swords, Check, X, Search, Bot, Crown, Flame, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageShell } from '@/components/PageShell';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { LockedFeature } from '@/components/LockedFeature';
import { OnlineRadar, useOnlineCount } from '@/features/tournament/OnlineRadar';
import { useToast } from '@/hooks/use-toast';
import { useFullAccess } from '@/hooks/useAuth';
import { useLeaderboard, useDuelList, useChallengeFriend, useRespondDuel, useRandomMatch } from '@/hooks/useDuels';
import { useFriendsList } from '@/hooks/useFriends';
import { useOnlineUsers } from '@/hooks/usePresence';
import { cn } from '@/lib/utils';
import { safeStorage } from '@/lib/safeStorage';
import { useT } from '@/hooks/useT';
import { getTestLang } from '@/lib/testLang';
import '@/features/tournament/tournament.css';

// League by points (a point = a correct answer in a duel): gives every row a goal to chase.
const LEAGUES = [
  { min: 250, uz: 'Платина', ru: 'Платина', cls: 'bg-[hsl(190_80%_50%/0.16)] text-[hsl(190_85%_38%)]' },
  { min: 100, uz: 'Олтин', ru: 'Золото', cls: 'bg-[hsl(45_92%_55%/0.2)] text-[hsl(40_90%_38%)]' },
  { min: 30, uz: 'Кумуш', ru: 'Серебро', cls: 'bg-[hsl(220_9%_60%/0.2)] text-[hsl(220_9%_38%)]' },
  { min: 0, uz: 'Бронза', ru: 'Бронза', cls: 'bg-[hsl(25_75%_55%/0.18)] text-[hsl(25_70%_38%)]' },
];
const leagueOf = (points: number) => LEAGUES.find((l) => points >= l.min) ?? LEAGUES[LEAGUES.length - 1];

type Row = { user_id: string; login: string; avatar_url: string | null; battles: number; correct_answers: number };

const LeaderboardPage = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const fullAccess = useFullAccess();
  const { data: rows, isLoading } = useLeaderboard();
  const myUserId = safeStorage.getItem('user_id');

  const { data: friendsData } = useFriendsList();
  const onlineIds = useOnlineUsers();
  const { data: duelData } = useDuelList();
  const challengeFriend = useChallengeFriend();
  const respondDuel = useRespondDuel();
  const t = useT();
  const isRu = getTestLang() === 'ru';
  const match = useRandomMatch((duelId) => navigate(`/duel/${duelId}`));

  const onlineCount = useOnlineCount();

  if (!fullAccess) return <LockedFeature title={t('Турнир', 'Турнир')} />;

  const handleChallenge = (targetLogin: string) => {
    challengeFriend.mutate(targetLogin, {
      onSuccess: (data) => navigate(`/duel/${data.duel_id}`),
      onError: () => toast({ title: t('Хатолик', 'Ошибка'), description: t('Чақирувни юбориб бўлмади', 'Не удалось отправить вызов'), variant: 'destructive' }),
    });
  };

  const handleAcceptDuel = (duelId: string) => {
    respondDuel.mutate({ duelId, accept: true }, { onSuccess: () => navigate(`/duel/${duelId}`) });
  };

  const list = (rows ?? []) as Row[];
  const myIndex = list.findIndex((r) => r.user_id === myUserId);
  const me = myIndex >= 0 ? list[myIndex] : null;
  const top3 = list.slice(0, 3);
  const rest = list.slice(3);
  const myPoints = me?.correct_answers ?? 0;
  const curLeague = leagueOf(myPoints);
  const nextLeague = [...LEAGUES].reverse().find((l) => l.min > myPoints) ?? null;

  const statusText =
    match.state === 'searching'
      ? `${match.seconds} ${t('сония', 'сек')} · ${t('ҳозир онлайн бўлганлар орасидан', 'среди тех, кто сейчас онлайн')}`
      : match.state === 'nobody'
        ? t('Ҳозирча ҳеч ким топилмади — ботга қарши ўйнанг ёки дўстингизни чақиринг.', 'Пока никого нет — сыграйте с ботом или вызовите друга.')
        : match.state === 'locked'
          ? t('Тасодифий рақиб учун тўлиқ тариф керак.', 'Случайный соперник доступен с полным тарифом.')
          : match.state === 'limit'
            ? t('Бир соатда жуда кўп мусобақа. Бироз кутинг.', 'Слишком много дуэлей за час. Немного подождите.')
            : match.state === 'error'
              ? t('Уланишда хатолик. Қайта уриниб кўринг.', 'Ошибка соединения. Попробуйте ещё раз.')
              : t('10 савол · 20 сония · ким тез ва тўғри', '10 вопросов · 20 секунд · кто быстрее и точнее');

  // arena: who is online right now + the start buttons (phone: centred stack; desktop: text left, radar right)
  const hero = (
    <section className="t-hero relative overflow-hidden px-4 pb-5 pt-4 text-center lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-center lg:gap-10 lg:px-9 lg:py-8 lg:text-left">
      <div>
        <div className="mb-3 flex items-center justify-between lg:mb-5 lg:justify-start lg:gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider">
            <Flame className="h-3.5 w-3.5" />
            {t('Мусобақа майдони', 'Арена')}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-bold">
            <span className="t-live h-2 w-2 rounded-full bg-[#4ade80]" />
            <span className="tabular-nums">{onlineCount}</span> {t('онлайн', 'онлайн')}
          </span>
        </div>
        <h2 className="sa-disp hidden text-[2.1rem] font-black leading-[1.1] lg:block">{t('Рақибингизни топинг ва ютинг', 'Найдите соперника и победите')}</h2>
        <p className="mt-3 text-sm opacity-90 lg:max-w-md lg:text-base">{statusText}</p>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:mt-6 lg:max-w-xl">
          {match.state === 'searching' ? (
            <button type="button" onClick={match.cancel} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/20 font-bold text-white active:scale-[0.98] sm:col-span-2 lg:h-14">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t('Бекор қилиш', 'Отмена')}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={match.start}
                disabled={match.state === 'locked'}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white font-extrabold text-[var(--sa-blue)] shadow-lg active:scale-[0.98] disabled:opacity-60 lg:h-14 lg:text-lg"
              >
                <Search className="h-5 w-5" />
                {match.state === 'nobody' || match.state === 'error' ? t('Яна излаш', 'Искать снова') : t('Рақиб излаш', 'Найти соперника')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/duel-bot', { state: { from: 'lb' } })}
                className={cn(
                  'flex h-12 items-center justify-center gap-2 rounded-2xl font-extrabold active:scale-[0.98] lg:h-14 lg:text-lg',
                  match.state === 'nobody' ? 'bg-[#facc15] text-[#1e293b] shadow-lg' : 'bg-white/20 text-white',
                )}
              >
                <Bot className="h-5 w-5" />
                {t('Ботга қарши', 'Играть с ботом')}
              </button>
            </>
          )}
        </div>
        {/* desktop: three quick numbers under the buttons */}
        <div className="mt-6 hidden max-w-xl grid-cols-3 gap-3 lg:grid">
          {[
            { v: String(onlineCount), l: t('ҳозир онлайн', 'онлайн сейчас') },
            { v: me ? `#${myIndex + 1}` : '–', l: t('сизнинг ўрнингиз', 'ваше место') },
            { v: String(myPoints), l: t('очко', 'очков') },
          ].map((x) => (
            <div key={x.l} className="rounded-2xl bg-white/15 px-4 py-3">
              <p className="sa-disp text-2xl font-black tabular-nums">{x.v}</p>
              <p className="text-xs opacity-80">{x.l}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 lg:mt-0">
        <OnlineRadar className="max-w-[17.5rem] lg:max-w-[23rem]" />
      </div>
    </section>
  );

  const invites = ((duelData?.incoming?.length ?? 0) > 0 || (duelData?.outgoing?.length ?? 0) > 0 || (duelData?.active?.length ?? 0) > 0) && (
    <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
      {(duelData?.incoming?.length ?? 0) > 0 && (
        <div className="sa-card p-4">
          <h2 className="mb-3 sa-disp font-bold text-foreground">{t('Мусобақа чақирувлари', 'Вызовы на дуэль')}</h2>
          <div className="space-y-2">
            {duelData!.incoming.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={d.opponent_user.avatar_url ?? undefined} />
                    <AvatarFallback>{d.opponent_user.login.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-foreground">{d.opponent_user.login} {t('сизни мусобақага чақирди', 'вызывает вас на дуэль')}</span>
                </div>
                <div className="flex gap-2">
                  <Button size="icon" variant="outline" onClick={() => handleAcceptDuel(d.id)}><Check className="h-4 w-4" /></Button>
                  <Button size="icon" variant="outline" onClick={() => respondDuel.mutate({ duelId: d.id, accept: false })}><X className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {(duelData?.outgoing?.length ?? 0) > 0 && (
        <div className="sa-card p-4">
          <h2 className="mb-3 sa-disp font-bold text-foreground">{t('Юборилган чақирувлар', 'Отправленные вызовы')}</h2>
          <div className="space-y-2">
            {duelData!.outgoing.map((d) => (
              <button key={d.id} className="flex w-full items-center gap-2 text-left" onClick={() => navigate(`/duel/${d.id}`)}>
                <Avatar className="h-8 w-8">
                  <AvatarImage src={d.opponent_user.avatar_url ?? undefined} />
                  <AvatarFallback>{d.opponent_user.login.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="text-sm text-muted-foreground">
                  {isRu ? `Ожидаем ответа от ${d.opponent_user.login}...` : `${d.opponent_user.login} жавобини кутмоқда...`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {(duelData?.active?.length ?? 0) > 0 && (
        <div className="sa-card p-4">
          <h2 className="mb-3 sa-disp font-bold text-foreground">{t('Давом этаётган мусобақалар', 'Дуэли в процессе')}</h2>
          <div className="space-y-2">
            {duelData!.active.map((d) => (
              <button key={d.id} className="flex w-full items-center gap-2 text-left" onClick={() => navigate(`/duel/${d.id}`)}>
                <Avatar className="h-8 w-8">
                  <AvatarImage src={d.opponent_user.avatar_url ?? undefined} />
                  <AvatarFallback>{d.opponent_user.login.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="text-sm text-foreground">
                  {isRu ? `Дуэль с ${d.opponent_user.login} продолжается` : `${d.opponent_user.login} билан мусобақа давом этмоқда`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const placeCard = (
    <div className="sa-card flex items-center gap-3 p-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--sa-blue-soft)] sa-disp text-lg font-black text-[var(--sa-blue)] tabular-nums">
        {me ? `#${myIndex + 1}` : '–'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="sa-disp font-extrabold text-foreground">{me ? t('Сизнинг ўрнингиз', 'Ваше место') : t('Жадвалга киринг', 'Попадите в таблицу')}</p>
        <p className="text-sm text-muted-foreground">
          {me
            ? `${me.correct_answers} ${t('очко', 'очков')} · ${me.battles} ${t('мусобақа', 'дуэлей')}`
            : t('Биринчи мусобақани ўйнанг — ўрнингиз пайдо бўлади', 'Сыграйте первую дуэль — и ваше место появится')}
        </p>
      </div>
      {me && <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold', curLeague.cls)}>{t(curLeague.uz, curLeague.ru)}</span>}
    </div>
  );

  const friendsCard = (
    <div className="sa-card flex flex-col p-4 lg:p-5">
      <h2 className="mb-3 sa-disp font-bold text-foreground lg:text-lg">{t('Дўстларни мусобақага чақириш', 'Вызвать друга на дуэль')}</h2>
      {(friendsData?.friends?.length ?? 0) === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center lg:py-8">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--sa-blue-soft)] text-[var(--sa-blue)]"><Users className="h-7 w-7" /></span>
          <p className="max-w-[16rem] text-sm text-muted-foreground">{t('Дўстларингиз йўқ — аввал профилда дўст қўшинг', 'У вас нет друзей — сначала добавьте друга в профиле')}</p>
          <Button size="sm" variant="outline" onClick={() => navigate('/profile')}>{t('Дўст қўшиш', 'Добавить друга')}</Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {friendsData!.friends.map((f) => {
            const isOnline = onlineIds.has(f.id);
            return (
              <div key={f.id} className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="relative">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={f.avatar_url ?? undefined} />
                      <AvatarFallback>{f.login.slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card ${isOnline ? 'bg-green-500' : 'bg-muted-foreground/40'}`} />
                  </div>
                  <span className="truncate text-sm text-foreground">{f.login}</span>
                  <span className="text-xs text-muted-foreground">{isOnline ? t('онлайн', 'онлайн') : t('офлайн', 'офлайн')}</span>
                </div>
                <Button size="sm" variant="outline" disabled={!isOnline || challengeFriend.isPending} onClick={() => handleChallenge(f.login)}>
                  <Swords className="mr-1 h-4 w-4" />
                  {t('Мусобақа', 'Дуэль')}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // desktop: the league ladder with the way to the next one
  const leaguesCard = (
    <div className="sa-card p-5">
      <h2 className="mb-1 sa-disp text-lg font-bold text-foreground">{t('Лигалар', 'Лиги')}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{t('Дуэлда ҳар бир тўғри жавоб = 1 очко', 'Каждый правильный ответ в дуэли = 1 очко')}</p>
      <div className="space-y-2.5">
        {[...LEAGUES].reverse().map((l) => {
          const reached = myPoints >= l.min;
          const current = curLeague.min === l.min;
          return (
            <div key={l.min} className={cn('flex items-center gap-3 rounded-2xl px-3 py-2.5', current ? 'bg-[var(--sa-blue-soft)] ring-1 ring-[var(--sa-blue)]/40' : 'bg-secondary/50')}>
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-black', l.cls, !reached && 'opacity-50')}>{l.min}</span>
              <div className="min-w-0 flex-1">
                <p className={cn('sa-disp font-bold', reached ? 'text-foreground' : 'text-muted-foreground')}>{t(l.uz, l.ru)}</p>
                <p className="text-xs text-muted-foreground">{l.min === 0 ? t('Бошланғич', 'Старт') : `${l.min}+ ${t('очко', 'очков')}`}</p>
              </div>
              {current && <span className="rounded-full bg-[var(--sa-blue)] px-2 py-0.5 text-[10px] font-bold text-white">{t('Сиз', 'Вы')}</span>}
            </div>
          );
        })}
      </div>
      {nextLeague && (
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
            <span>{t('Кейинги лига', 'До следующей лиги')}: {t(nextLeague.uz, nextLeague.ru)}</span>
            <span className="tabular-nums">{myPoints}/{nextLeague.min}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-[var(--sa-blue)]" style={{ width: `${Math.min(100, ((myPoints - curLeague.min) / (nextLeague.min - curLeague.min)) * 100)}%` }} />
          </div>
        </div>
      )}
    </div>
  );

  const podiumBlock = list.length > 0 ? <Podium top3={top3} myUserId={myUserId} onlineIds={onlineIds} /> : null;

  const restRows = (
    <div className="sa-card divide-y divide-border/50 overflow-hidden lg:grid lg:grid-cols-2 lg:divide-y-0">
      {rest.map((row, i) => {
        const rank = i + 4;
        const isMe = row.user_id === myUserId;
        const lg = leagueOf(row.correct_answers);
        return (
          <div key={row.user_id} className={cn('flex items-center gap-3 px-4 py-3 lg:border-b lg:border-border/50 lg:px-5', isMe && 'bg-[var(--sa-blue-soft)]')}>
            <span className="w-7 shrink-0 text-center text-sm font-black tabular-nums text-muted-foreground">{rank}</span>
            <div className="relative shrink-0">
              <Avatar className="h-10 w-10">
                <AvatarImage src={row.avatar_url ?? undefined} />
                <AvatarFallback>{row.login.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className={cn('absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card', onlineIds.has(row.user_id) ? 'bg-success' : 'bg-muted-foreground/40')} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-foreground">{row.login}</p>
              <p className="text-xs text-muted-foreground">
                <span className={cn('mr-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold', lg.cls)}>{t(lg.uz, lg.ru)}</span>
                {row.battles} {t('та мусобақа', 'дуэлей')}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="sa-disp text-xl font-black leading-none tabular-nums text-foreground">{row.correct_answers}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">{t('очко', 'очков')}</p>
            </div>
          </div>
        );
      })}
    </div>
  );

  const tableTitle = (
    <h2 className="mb-3 flex items-center gap-2 px-1 sa-disp text-lg font-extrabold text-foreground">
      <Crown className="h-5 w-5 text-[hsl(45_92%_50%)]" />
      {t('Турнир жадвали', 'Таблица турнира')}
    </h2>
  );
  const emptyText = t('Ҳали мусобақалар ўтказилмаган — биринчи бўлинг!', 'Дуэлей ещё не было — станьте первым!');

  return (
    <PageShell title={t('Турнир', 'Турнир')} onBack={() => navigate('/')}>
      <div className="mx-auto max-w-[72rem] space-y-4 lg:space-y-5">
        {hero}
        {invites}

        {/* phone / narrow: one column */}
        <div className="space-y-4 lg:hidden">
          {placeCard}
          {friendsCard}
          {tableTitle}
          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : list.length === 0 ? (
            <div className="sa-card py-12 text-center"><p className="text-muted-foreground">{emptyText}</p></div>
          ) : (
            <>
              {podiumBlock}
              {rest.length > 0 && restRows}
            </>
          )}
        </div>

        {/* desktop: a row of three cards, then the rest of the table across the whole page */}
        <div className="hidden lg:block">
          <div className="grid grid-cols-3 items-stretch gap-5">
            <div className="sa-card flex flex-col p-5">
              <h2 className="mb-4 flex items-center gap-2 sa-disp text-lg font-bold text-foreground">
                <Crown className="h-5 w-5 text-[hsl(45_92%_50%)]" />
                {t('Етакчилар', 'Лидеры')}
              </h2>
              {isLoading ? (
                <div className="flex flex-1 items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
              ) : podiumBlock ? (
                <div className="my-auto">{podiumBlock}</div>
              ) : (
                <p className="my-auto py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
              )}
            </div>
            {friendsCard}
            {leaguesCard}
          </div>
          {rest.length > 0 && (
            <div className="mt-6">
              {tableTitle}
              {restRows}
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
};

const PODIUM = [
  { place: 2, h: 'h-24', ring: 'ring-[hsl(220_9%_70%)]', medal: 'bg-[hsl(220_9%_70%)]', glow: '' },
  { place: 1, h: 'h-32', ring: 'ring-[hsl(45_92%_55%)]', medal: 'bg-[hsl(45_92%_55%)]', glow: 't-podium-1' },
  { place: 3, h: 'h-20', ring: 'ring-[hsl(25_75%_55%)]', medal: 'bg-[hsl(25_75%_55%)]', glow: '' },
];

function Podium({ top3, myUserId, onlineIds }: { top3: Row[]; myUserId: string | null; onlineIds: Set<string> }) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 items-end gap-2">
      {PODIUM.map((slot) => {
        const row = top3[slot.place - 1];
        if (!row) return <div key={slot.place} />;
        const isMe = row.user_id === myUserId;
        return (
          <div key={slot.place} className="flex min-w-0 flex-col items-center">
            {slot.place === 1 && <Crown className="mb-1 h-6 w-6 text-[hsl(45_92%_50%)]" />}
            <div className="relative">
              <Avatar className={cn('h-14 w-14 ring-[3px]', slot.ring, slot.place === 1 && 'h-[4.25rem] w-[4.25rem]')}>
                <AvatarImage src={row.avatar_url ?? undefined} />
                <AvatarFallback className="font-black">{row.login.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className={cn('absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-card', onlineIds.has(row.user_id) ? 'bg-success' : 'bg-muted-foreground/40')} />
            </div>
            <p className={cn('mt-1.5 w-full truncate text-center text-[13px] font-bold', isMe ? 'text-[var(--sa-blue)]' : 'text-foreground')}>{row.login}</p>
            <div className={cn('mt-1.5 flex w-full flex-col items-center justify-start rounded-t-2xl pt-2 text-white', slot.h, slot.medal, slot.glow)}>
              <span className="sa-disp text-2xl font-black leading-none">{slot.place}</span>
              <span className="mt-1 sa-disp text-sm font-extrabold tabular-nums">{row.correct_answers}</span>
              <span className="text-[10px] font-semibold opacity-90">{t('очко', 'очков')}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default LeaderboardPage;
