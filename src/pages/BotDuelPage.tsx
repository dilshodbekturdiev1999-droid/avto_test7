import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, DoorOpen, Loader2, Swords, Trophy } from 'lucide-react';
import { QuestionView } from '@/components/QuestionView';
import { QuestionNumbers } from '@/components/QuestionNumbers';
import { TestShell } from '@/components/TestShell';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useFullAccess } from '@/hooks/useAuth';
import { LockedFeature } from '@/components/LockedFeature';
import { useT } from '@/hooks/useT';
import { cn, isAnswerCorrect } from '@/lib/utils';
import { getTestLang } from '@/lib/testLang';
import { getBundledRandomQuestions, type QuestionWithImage } from '@/lib/offlineContent';
import { recordAnswer } from '@/features/study/studyState';
import { botSticker, botThinkSeconds, planBotAnswers, randomBotName, randomPace, type BotMoment } from '@/features/tournament/bots';
import { StickerLayer, StickerPicker, useStickerFeed } from '@/features/tournament/Reactions';

const TOTAL = 10;
const QUESTION_MS = 20_000;
const FEEDBACK_MS = 700;
const COUNTDOWN_S = 5;

type Phase = 'loading' | 'countdown' | 'play' | 'done';

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center px-4 py-8">{children}</div>;
}

/**
 * Practice duel against a computer opponent that looks like an ordinary player. It runs in
 * the phone only (no server, works offline) and does not change the tournament table.
 * The opponent answers exactly 80% of the questions correctly, thinks 3 to 20 seconds per
 * question and sends stickers now and then.
 */
const BotDuelPage = () => {
  const navigate = useNavigate();
  const fromLeaderboard = (useLocation().state as { from?: string } | null)?.from === 'lb';
  const t = useT();
  const fullAccess = useFullAccess();

  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<Phase>('loading');
  const [questions, setQuestions] = useState<QuestionWithImage[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [botDone, setBotDone] = useState(0);
  const [botScore, setBotScore] = useState(0);
  const [count, setCount] = useState(COUNTDOWN_S);
  const [now, setNow] = useState(() => Date.now());
  const [leaveOpen, setLeaveOpen] = useState(false);
  const botName = useMemo(() => randomBotName(), [round]); // eslint-disable-line react-hooks/exhaustive-deps
  const feed = useStickerFeed();

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const questionStart = useRef(0);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const playerFinished = useRef(false);
  const botFinished = useRef(false);
  const botScoreRef = useRef(0);
  // history entries added by the Back-button guard below, so leaving can remove them all
  const guardPushes = useRef(0);
  const leaving = useRef(false);

  /** Leave the practice game for good: drop our guard entries so Back never returns here. */
  const leave = useCallback(
    (target: '/leaderboard' | '/') => {
      leaving.current = true;
      const n = guardPushes.current;
      guardPushes.current = 0;
      if (target === '/leaderboard' && fromLeaderboard) {
        window.history.go(-(n + 1)); // straight back onto the tournament page we came from
        return;
      }
      if (n > 0) {
        const once = () => {
          window.removeEventListener('popstate', once);
          navigate(target, { replace: true });
        };
        window.addEventListener('popstate', once);
        window.history.go(-n);
      } else {
        navigate(target, { replace: true });
      }
    },
    [fromLeaderboard, navigate],
  );

  const botSays = useCallback(
    (moment: BotMoment, delay = 900 + Math.random() * 1600) => {
      const id = botSticker(moment);
      if (!id) return;
      botTimers.current.push(setTimeout(() => feed.show(id, false, botName), delay));
    },
    [feed, botName],
  );

  // ---- load a fresh set of questions for every round ----
  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setAnswers({});
    setIndex(0);
    setBotDone(0);
    setBotScore(0);
    botScoreRef.current = 0;
    playerFinished.current = false;
    botFinished.current = false;
    getBundledRandomQuestions(TOTAL, getTestLang()).then((list) => {
      if (cancelled) return;
      list.forEach((q) => {
        if (q.image_url) new Image().src = q.image_url;
      });
      setQuestions(list);
      setCount(COUNTDOWN_S);
      setPhase('countdown');
    });
    return () => {
      cancelled = true;
    };
  }, [round]);

  // ---- countdown ----
  useEffect(() => {
    if (phase !== 'countdown') return;
    if (count <= 0) {
      setPhase('play');
      return;
    }
    if (count === COUNTDOWN_S - 1) botSays('start', 600);
    const id = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [phase, count, botSays]);

  // ---- the bot plays on its own clock ----
  useEffect(() => {
    if (phase !== 'play' || questions.length === 0) return;
    const plan = planBotAnswers(questions.length);
    const pace = randomPace();
    let i = 0;
    const step = () => {
      if (i >= questions.length) {
        botFinished.current = true;
        return;
      }
      let think = botThinkSeconds(pace);
      // once the student is done, the bot hurries so nobody waits half a minute at the end
      if (playerFinished.current) think = Math.max(1.5, think * 0.35);
      botTimers.current.push(
        setTimeout(() => {
          const right = plan[i];
          if (right) botScoreRef.current += 1;
          setBotScore(botScoreRef.current);
          setBotDone(i + 1);
          if (right) {
            if (think < 6) botSays('bot-right-fast');
          } else botSays('bot-wrong');
          i += 1;
          botTimers.current.push(setTimeout(step, FEEDBACK_MS));
        }, think * 1000),
      );
    };
    step();
    return () => {
      botTimers.current.forEach(clearTimeout);
      botTimers.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, questions]);

  // ---- clock for the question timer ----
  useEffect(() => {
    if (phase !== 'play') return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    questionStart.current = Date.now();
  }, [index, phase]);

  const current = questions[index];

  const record = useCallback(
    (questionId: string, answerId: string) => {
      const next = { ...answersRef.current, [questionId]: answerId };
      setAnswers(next);
      answersRef.current = next;
      if (answerId) {
        const q = questions.find((x) => x.id === questionId);
        const picked = q?.answers.find((a) => a.id === answerId);
        const ok = !!picked && isAnswerCorrect(picked.is_correct);
        recordAnswer(questionId, ok);
        if (!ok) botSays('player-wrong');
        else if (Date.now() - questionStart.current < 6000) botSays('player-right-fast');
      }
      if (advance.current) clearTimeout(advance.current);
      advance.current = setTimeout(() => {
        if (index >= questions.length - 1) {
          playerFinished.current = true;
          setIndex(questions.length);
        } else {
          setIndex((i) => i + 1);
        }
      }, answerId === '' ? 0 : FEEDBACK_MS);
    },
    [index, questions, botSays],
  );

  // time ran out on a question: counts as wrong and the game moves on
  useEffect(() => {
    if (phase !== 'play' || !current || answersRef.current[current.id] !== undefined) return;
    if (now - questionStart.current >= QUESTION_MS) record(current.id, '');
  }, [phase, current, now, record]);

  const myScore = useMemo(
    () =>
      questions.filter((q) => {
        const a = answers[q.id];
        const picked = q.answers.find((x) => x.id === a);
        return !!picked && isAnswerCorrect(picked.is_correct);
      }).length,
    [questions, answers],
  );

  const playerDone = phase === 'play' && questions.length > 0 && index >= questions.length;
  const bothDone = playerDone && botDone >= questions.length;

  useEffect(() => {
    if (bothDone) setPhase('done');
  }, [bothDone]);

  // final reactions from the bot
  const result = phase === 'done' ? (myScore > botScore ? 'win' : myScore < botScore ? 'lose' : 'draw') : null;
  useEffect(() => {
    if (result === 'win') botSays('lose', 700);
    else if (result === 'lose') botSays('win', 700);
    else if (result === 'draw') botSays('draw', 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  useEffect(
    () => () => {
      if (advance.current) clearTimeout(advance.current);
      botTimers.current.forEach(clearTimeout);
    },
    [],
  );

  // Android Back asks first
  useEffect(() => {
    if (phase !== 'play' && phase !== 'countdown') return;
    window.history.pushState(null, '', window.location.href);
    guardPushes.current += 1;
    const onPop = () => {
      if (leaving.current) return;
      window.history.pushState(null, '', window.location.href);
      guardPushes.current += 1;
      setLeaveOpen(true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [phase]);

  if (!fullAccess) return <LockedFeature title={t('Турнир', 'Турнир')} />;

  const leaveDialog = (
    <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Мусобақадан чиқасизми?', 'Выйти из игры?')}</DialogTitle>
          <DialogDescription>{t('Бу машқ ўйини, натижа сақланмайди.', 'Это тренировочная игра, результат не сохранится.')}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => setLeaveOpen(false)}>{t('Давом этиш', 'Остаться')}</Button>
          <Button variant="destructive" onClick={() => leave('/leaderboard')}>
            <DoorOpen className="mr-2 h-4 w-4" />
            {t('Чиқиш', 'Выйти')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const botAvatar = (size: string) => (
    <Avatar className={size}>
      <AvatarFallback className="bg-primary/15 font-black text-primary">{botName.slice(0, 1).toUpperCase()}</AvatarFallback>
    </Avatar>
  );

  if (phase === 'loading') {
    return (
      <Centered>
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </Centered>
    );
  }

  if (phase === 'countdown') {
    return (
      <Centered>
        <div className="w-full max-w-md rounded-2xl border-2 bg-card p-8 text-center">
          <div className="mx-auto mb-3 w-fit">{botAvatar('h-14 w-14')}</div>
          <p className="text-sm text-muted-foreground">{t('Рақиб', 'Соперник')}</p>
          <p className="mb-6 text-lg font-bold text-foreground">{botName}</p>
          <p key={count} className="mb-2 text-7xl font-extrabold text-primary animate-scale-in">{Math.max(1, count)}</p>
          <p className="mb-6 text-muted-foreground">{t('Тайёр бўлинг!', 'Приготовьтесь!')}</p>
          <Button variant="outline" onClick={() => setLeaveOpen(true)}>
            <DoorOpen className="mr-2 h-4 w-4" />
            {t('Чиқиш', 'Выйти')}
          </Button>
        </div>
        {leaveDialog}
        <StickerLayer items={feed.items} />
      </Centered>
    );
  }

  if (phase === 'done' && result) {
    const won = result === 'win';
    const draw = result === 'draw';
    return (
      <Centered>
        <div className={cn('w-full max-w-md rounded-2xl border-2 bg-card p-8 text-center animate-scale-in', draw ? 'border-border' : won ? 'border-success/50' : 'border-destructive/50')}>
          <div className={cn('mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full', draw ? 'bg-muted' : won ? 'bg-success/20' : 'bg-destructive/20')}>
            <Trophy className={cn('h-10 w-10', draw ? 'text-muted-foreground' : won ? 'text-success' : 'text-destructive')} />
          </div>
          <h2 className="mb-2 text-2xl font-bold text-foreground">
            {draw ? t('Дурранг!', 'Ничья!') : won ? t('Сиз ютдингиз! 🎉', 'Вы выиграли! 🎉') : t('Бу сафар ютқаздингиз', 'В этот раз проиграли')}
          </h2>
          <p className="mb-5 text-sm text-muted-foreground">{t('Машқ ўйини — жадвалга таъсир қилмайди', 'Тренировочная игра — таблицу не меняет')}</p>
          <div className="mb-6 flex items-center justify-center gap-6">
            <div>
              <p className="text-sm text-muted-foreground">{t('Сиз', 'Вы')}</p>
              <p className="text-3xl font-bold text-foreground">{myScore}</p>
            </div>
            <span className="text-muted-foreground">:</span>
            <div>
              <p className="text-sm text-muted-foreground">{botName}</p>
              <p className="text-3xl font-bold text-foreground">{botScore}</p>
            </div>
          </div>
          <Button onClick={() => setRound((r) => r + 1)} className="mb-3 w-full">
            <Swords className="mr-2 h-4 w-4" />
            {t('Яна ўйнаш', 'Сыграть ещё')}
          </Button>
          <Button variant="outline" onClick={() => leave('/leaderboard')} className="mb-3 w-full">
            <Trophy className="mr-2 h-4 w-4" />
            {t('Турнирга қайтиш', 'К турниру')}
          </Button>
          <Button variant="ghost" onClick={() => leave('/')} className="w-full">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('Бош саҳифа', 'На главную')}
          </Button>
        </div>
        <StickerLayer items={feed.items} />
      </Centered>
    );
  }

  if (playerDone || !current) {
    return (
      <Centered>
        <div className="w-full max-w-md rounded-2xl border-2 bg-card p-8 text-center">
          <Loader2 className="mx-auto mb-6 h-10 w-10 animate-spin text-primary" />
          <p className="mb-2 text-foreground">{t('Жавоблар юборилди', 'Ответы отправлены')}</p>
          <p className="text-muted-foreground">
            {t('Кутмоқдамиз', 'Ждём, когда закончит')} {botName}... ({botDone}/{questions.length})
          </p>
        </div>
        <StickerLayer items={feed.items} />
      </Centered>
    );
  }

  const secondsLeft = Math.max(0, Math.ceil((QUESTION_MS - (now - questionStart.current)) / 1000));
  const selected = answers[current.id] ?? null;

  return (
    <>
      <TestShell
        header={
          <>
            <Button variant="ghost" size="icon" onClick={() => setLeaveOpen(true)} aria-label={t('Чиқиш', 'Выйти')}>
              <DoorOpen className="h-5 w-5" />
            </Button>
            {botAvatar('h-7 w-7')}
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              {botName} <span className="font-semibold tabular-nums text-foreground">· {botDone}/{questions.length}</span>
            </span>
            <StickerPicker
              onSend={(id) => {
                feed.show(id, true, '');
                if (Math.random() < 0.4) {
                  const reply = id === 'clown' || id === 'laugh' ? 'laugh' : id === 'devil' ? 'cool' : id === 'hi' ? 'hi' : 'think';
                  botTimers.current.push(setTimeout(() => feed.show(reply, false, botName), 900 + Math.random() * 1500));
                }
              }}
            />
            <span className={cn('shrink-0 rounded-full px-3 py-1 text-sm font-bold tabular-nums', secondsLeft <= 5 ? 'bg-destructive/15 text-destructive' : 'bg-secondary text-foreground')}>{secondsLeft}</span>
            <span className="shrink-0 text-sm text-muted-foreground">{index + 1}/{questions.length}</span>
          </>
        }
        progress={{ current: index + 1, total: questions.length }}
        numbers={<QuestionNumbers questions={questions} currentIndex={index} answers={answers} />}
      >
        <QuestionView
          question={current}
          selectedAnswer={selected}
          onSelectAnswer={(answerId) => {
            if (answersRef.current[current.id] !== undefined) return;
            record(current.id, answerId);
          }}
        />
      </TestShell>
      <StickerLayer items={feed.items} />
      {leaveDialog}
    </>
  );
};

export default BotDuelPage;
