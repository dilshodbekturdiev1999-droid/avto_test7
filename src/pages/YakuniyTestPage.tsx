import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { ResultStage } from '@/features/celebrate/stage/ResultStage';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Trophy, RotateCcw, Play, Lock } from 'lucide-react';
import { QuestionView } from '@/components/QuestionView';
import { TestShell } from '@/components/TestShell';
import { recordAnswer } from '@/features/study/studyState';
import { celebrate } from '@/features/celebrate/celebrate';
import { SaveButton } from '@/features/study/SaveButton';
import { QuestionNumbers } from '@/components/QuestionNumbers';
import { invokeFunction } from '@/integrations/supabase/functionsClient';
import { getDeviceId } from '@/lib/deviceId';
import { clearSession, useExtrasAccess } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { cn, isAnswerCorrect } from '@/lib/utils';
import { QuestionWithAnswers } from '@/types/database';
import { safeStorage } from '@/lib/safeStorage';
import { getTestLang } from '@/lib/testLang';
import { useT } from '@/hooks/useT';

type FinalTestQuestion = QuestionWithAnswers & { image_url?: string | null };
type RawFinalTestQuestion = Omit<FinalTestQuestion, 'answers'> & {
  answers: QuestionWithAnswers['answers'] | string | null;
};

const QUESTION_COUNT_OPTIONS = [20, 50, 100, 200] as const;

const YakuniyTestPage = () => {
  const navigate = useNavigate();
  const t = useT();
  const fullAccess = useExtrasAccess();

  const [questionCount, setQuestionCount] = useState<number>(20);
  const [questions, setQuestions] = useState<FinalTestQuestion[]>([]);
  const [testStarted, setTestStarted] = useState(false);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [isFinished, setIsFinished] = useState(false);
  const [score, setScore] = useState(0);
  const [wrongQuestionIds, setWrongQuestionIds] = useState<string[]>([]);

  // Mistake review mode
  const [mistakeMode, setMistakeMode] = useState(false);
  const [mistakeQueue, setMistakeQueue] = useState<string[]>([]);
  const [mistakeInitialCount, setMistakeInitialCount] = useState(0);
  const [mistakeAnswer, setMistakeAnswer] = useState<string | null>(null);
  const [mistakeFinished, setMistakeFinished] = useState(false);

  const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear auto-next timer on question change / unmount
  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current) {
        clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
      }
    };
  }, [currentIndex]);

  const startTest = async () => {
    setIsLoadingQuestions(true);
    setLoadError(null);
    setCurrentIndex(0);
    setAnswers({});
    setIsFinished(false);
    setWrongQuestionIds([]);

    const session_token = safeStorage.getItem('session_token');
    const device_id = getDeviceId();

    if (!session_token) {
      clearSession();
      setIsLoadingQuestions(false);
      navigate('/auth');
      return;
    }

    try {
      const { data, error } = await invokeFunction<RawFinalTestQuestion[]>('get-data', {
        action: 'random-final-test',
        session_token,
        device_id,
        count: questionCount,
        lang: getTestLang(),
      });
      if (error) throw new Error(error);

      const items = data || [];
      const questionsWithAnswers: FinalTestQuestion[] = items.map((q: RawFinalTestQuestion) => ({
        id: q.id,
        topic_id: q.topic_id,
        question_uz_cyr: q.question_uz_cyr,
        image_path: q.image_path,
        image_url: q.image_url,
        order_index: q.order_index,
        answers: Array.isArray(q.answers) ? q.answers : JSON.parse(q.answers || '[]')
      }));

      setQuestions(questionsWithAnswers);
      setTestStarted(true);
    } catch (err) {
      console.error('Error loading random questions:', err);
      setLoadError(
        err instanceof Error && err.message === 'trial_locked'
          ? t('Якуний тест фақат тўлиқ обуна учун очиқ.', 'Финальный тест доступен только с полной подпиской.')
          : t('Тестни юклаб бўлмади. Илтимос, қайта кириб уриниб кўринг.', 'Не удалось загрузить тест. Пожалуйста, войдите заново и попробуйте ещё раз.')
      );
    } finally {
      setIsLoadingQuestions(false);
    }
  };

  // Preload images
  useEffect(() => {
    if (questions.length > 0) {
      questions.forEach(question => {
        const imageUrl = question.image_url;
        if (imageUrl) {
          const img = new Image();
          img.src = imageUrl;
        }
      });
    }
  }, [questions]);

  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length;

  // overrideAnswers: the auto-advance timer fires before React re-renders, so it
  // must pass the fresh answers itself, otherwise the last answer is not counted.
  const handleNext = useCallback((overrideAnswers?: Record<string, string>) => {
    const currentAnswers = overrideAnswers ?? answers;
    if (currentIndex < totalQuestions - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      let correct = 0;
      const wrongIds: string[] = [];
      const noCorrectAnswerIds: string[] = [];
      questions.forEach(q => {
        const selectedId = currentAnswers[q.id];
        const correctAnswer = q.answers.find(a => isAnswerCorrect(a.is_correct));
        if (!correctAnswer) noCorrectAnswerIds.push(q.id);
        if (selectedId && correctAnswer && selectedId === correctAnswer.id) {
          correct++;
        } else {
          wrongIds.push(q.id);
        }
      });
      if (noCorrectAnswerIds.length > 0) {
        console.warn('[YakuniyTest] Questions with no correct answer in DB:', noCorrectAnswerIds);
      }
      const percentage = Math.round((correct / totalQuestions) * 100);
      setScore(percentage);
      setWrongQuestionIds(wrongIds);
      setIsFinished(true);
      celebrate(totalQuestions >= 200 ? 'q200' : percentage >= 95 ? 'final' : 'failed', percentage);
    }
  }, [currentIndex, totalQuestions, questions, answers]);

  const handleSelectAnswer = useCallback((answerId: string) => {
    if (!currentQuestion) return;
    if (answers[currentQuestion.id]) return;
    const newAnswers = { ...answers, [currentQuestion.id]: answerId };
    setAnswers(newAnswers);
    const picked = currentQuestion.answers.find((a) => a.id === answerId);
    recordAnswer(currentQuestion.id, !!picked && isAnswerCorrect(picked.is_correct));
    if (autoNextTimerRef.current) clearTimeout(autoNextTimerRef.current);
    autoNextTimerRef.current = setTimeout(() => {
      handleNext(newAnswers);
    }, 1500);
  }, [currentQuestion, answers, handleNext]);

  const handlePrevious = useCallback(() => {
    if (autoNextTimerRef.current) {
      clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  }, [currentIndex]);

  const handleRestart = useCallback(() => {
    setTestStarted(false);
    setQuestions([]);
    setCurrentIndex(0);
    setAnswers({});
    setIsFinished(false);
    setScore(0);
    setWrongQuestionIds([]);
    setMistakeMode(false);
    setMistakeQueue([]);
    setMistakeFinished(false);
  }, []);

  const handleStartMistakeMode = useCallback(() => {
    setMistakeQueue(wrongQuestionIds);
    setMistakeInitialCount(wrongQuestionIds.length);
    setMistakeAnswer(null);
    setMistakeFinished(false);
    setMistakeMode(true);
    setIsFinished(false);
  }, [wrongQuestionIds]);

  const mistakeQuestion = useMemo(() => {
    if (!mistakeMode || mistakeQueue.length === 0) return null;
    return questions.find(q => q.id === mistakeQueue[0]) || null;
  }, [mistakeMode, mistakeQueue, questions]);

  const handleMistakeSelectAnswer = useCallback((answerId: string) => {
    if (!mistakeQuestion || mistakeAnswer) return;
    setMistakeAnswer(answerId);
    const correctAnswer = mistakeQuestion.answers.find(
      a => isAnswerCorrect(a.is_correct)
    );
    recordAnswer(mistakeQuestion.id, !!correctAnswer && answerId === correctAnswer.id);
    if (correctAnswer && answerId === correctAnswer.id) {
      setTimeout(() => {
        setMistakeQueue(prev => {
          const next = prev.slice(1);
          if (next.length === 0) {
            setMistakeFinished(true);
          }
          return next;
        });
        setMistakeAnswer(null);
      }, 1500);
    }
  }, [mistakeQuestion, mistakeAnswer]);

  const handleMistakeRetry = useCallback(() => {
    setMistakeAnswer(null);
  }, []);

  if (!testStarted) {
    return (
      <div className="min-h-screen flex items-center justify-center py-8 px-4">
        <div className="max-w-md w-full text-center p-8 rounded-2xl border-2 bg-card">
          <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 bg-primary/20">
            <Trophy className="w-10 h-10 text-primary" />
          </div>
          
          <h2 className="text-2xl font-bold text-foreground mb-4">
            {t('Якуний тест', 'Финальный тест')}
          </h2>

          <p className="text-muted-foreground mb-4">
            {t('Рандом саволлар барча мавзулардан. Ҳар сафар саволлар ўзгаради.', 'Случайные вопросы из всех тем. Каждый раз вопросы новые.')}
          </p>

          <div className="flex justify-center gap-2 mb-8">
            {QUESTION_COUNT_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  if (!fullAccess && n > 20) {
                    setLoadError(t('50, 100 ва 200 савол тариф билан очилади.', '50, 100 и 200 вопросов открываются с тарифом.'));
                    return;
                  }
                  setLoadError(null);
                  setQuestionCount(n);
                }}
                className={cn(
                  'px-4 py-2 rounded-lg text-sm font-medium border-2 transition-colors inline-flex items-center gap-1.5',
                  !fullAccess && n > 20 && 'opacity-60',
                  questionCount === n
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-secondary text-foreground border-primary/30 hover:opacity-90'
                )}
              >
                {!fullAccess && n > 20 && <Lock className="h-3.5 w-3.5" />}
                {n}
              </button>
            ))}
          </div>
          {loadError && (
            <p className="text-sm text-destructive mb-4" role="alert">
              {loadError}
            </p>
          )}
          
          <div className="flex flex-col gap-3">
            <Button onClick={startTest} disabled={isLoadingQuestions} className="w-full">
              <Play className="w-4 h-4 mr-2" />
              {isLoadingQuestions ? t('Юкланмоқда...', 'Загрузка...') : t('Тестни бошлаш', 'Начать тест')}
            </Button>
            <Button variant="outline" onClick={() => navigate(-1)} className="w-full">
              <ArrowLeft className="w-4 h-4 mr-2" />
              {t('Орқага', 'Назад')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Mistake mode finished screen
  if (mistakeMode && mistakeFinished) {
    return (
      <ResultStage
        kind="passed"
        value={100}
        title={t('Барча хатолар тузатилди', 'Все ошибки исправлены')}
        actions={[{ label: t('Бош саҳифа', 'На главную'), onClick: () => navigate('/') }]}
      />
    );
  }

  // Mistake mode question screen
  if (mistakeMode && mistakeQuestion) {
    const remaining = mistakeQueue.length;
    const fixed = mistakeInitialCount - remaining;
    const correctAnswer = mistakeQuestion.answers.find(
      a => isAnswerCorrect(a.is_correct)
    );
    const isWrong = mistakeAnswer !== null && mistakeAnswer !== correctAnswer?.id;

    return (
      <TestShell
        header={
          <>
            <Button variant="ghost" size="icon" onClick={() => navigate('/')} aria-label={t('Орқага', 'Назад')}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              {t('Хатолар устида ишлаш', 'Работа над ошибками')}
            </span>
            <span className="shrink-0 text-sm text-muted-foreground">
              {t('Қолди', 'Осталось')}: {remaining}/{mistakeInitialCount}
            </span>
          </>
        }
        progress={{ current: fixed, total: mistakeInitialCount }}
        footer={
          isWrong ? (
            <Button onClick={handleMistakeRetry} variant="outline" className="flex-1">
              <RotateCcw className="w-4 h-4 mr-2" />
              {t('Яна уриниб кўриш', 'Попробовать снова')}
            </Button>
          ) : undefined
        }
      >
        <QuestionView
          question={mistakeQuestion}
          selectedAnswer={mistakeAnswer}
          onSelectAnswer={handleMistakeSelectAnswer}
        />
      </TestShell>
    );
  }

  if (isFinished) {
    const passed = score >= 95;
    const canReviewMistakes = wrongQuestionIds.length > 0;
    return (
      <ResultStage
        key={passed ? 'p' : 'f'}
        kind={passed ? 'passed' : 'failed'}
        value={score}
        title={passed ? t('Якуний тест топширилди!', 'Итоговый тест сдан!') : t('Якуний тест топширилмади', 'Итоговый тест не сдан')}
        actions={[
          ...(canReviewMistakes ? [{ label: t('Хатолар устида ишлаш', 'Работа над ошибками'), onClick: handleStartMistakeMode }] : []),
          { label: t('Қайта бошлаш', 'Начать заново'), onClick: handleRestart, kind: canReviewMistakes ? ('secondary' as const) : ('primary' as const) },
          { label: t('Бош саҳифа', 'На главную'), onClick: () => navigate('/'), kind: 'link' as const },
        ]}
      />
    );
  }

  if (!currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">{t('Саволлар топилмади', 'Вопросы не найдены')}</p>
          <Button variant="outline" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            {t('Орқага', 'Назад')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <TestShell
      header={
        <>
          <Button variant="ghost" size="icon" onClick={() => navigate('/')} aria-label={t('Орқага', 'Назад')}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {t('Якуний тест', 'Финальный тест')}
          </span>
          <span className="shrink-0 text-sm text-muted-foreground">
            {currentIndex + 1}/{totalQuestions}
          </span>
        </>
      }
      progress={{ current: currentIndex + 1, total: totalQuestions }}
      numbers={
        <QuestionNumbers
          questions={questions}
          currentIndex={currentIndex}
          answers={answers}
          onSelect={(i) => {
            if (autoNextTimerRef.current) {
              clearTimeout(autoNextTimerRef.current);
              autoNextTimerRef.current = null;
            }
            setCurrentIndex(i);
          }}
        />
      }
    >
      <QuestionView
        question={currentQuestion}
        selectedAnswer={answers[currentQuestion.id] ?? null}
        onSelectAnswer={handleSelectAnswer}
        headerAction={<SaveButton kind="question" itemKey={currentQuestion.id} className="-mr-2 -mt-1" />}
      />
    </TestShell>
  );
};

export default YakuniyTestPage;
