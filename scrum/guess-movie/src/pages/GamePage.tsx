import { useCallback, useEffect, useReducer, useState } from 'react';
import { Button } from '../components/Button';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AnswerOptions } from '../components/AnswerOptions';
import { QuestionMedia } from '../components/QuestionMedia';
import { RevealPanel, type RevealStatus } from '../components/RevealPanel';
import { Timer } from '../components/Timer';
import { useQuestionBank } from '../game/useQuestionBank';
import { useRoundMedia } from '../game/useRoundMedia';
import { filterQuestions, readFilters } from '../game/filters';
import {
  answerTime,
  normalizeTitle,
  buildRound,
  createQuizState,
  quizReducer,
  REVEAL_TIME_SEC,
  ROUND_SIZE,
} from '../game/quiz';
import { QUESTION_TYPE_LABELS, QUESTION_TYPE_PROMPTS, type Question } from '../types/question';
import type { ResultState } from './ResultPage';
import styles from './GamePage.module.css';

export function GamePage() {
  const { key, search, state } = useLocation();
  const { bank, error } = useQuestionBank();
  if (!bank) return <RoundLoading error={error} />;
  if (state?.ranked && bank.length < ROUND_SIZE) return <Navigate to="/" replace />;
  const questions = filterQuestions(bank, readFilters(new URLSearchParams(search)));
  if (!questions.length) return <Navigate to={{ pathname: '/catalog', search }} replace />;
  return <PrepareRound key={key} bank={questions} search={search} ranked={state?.ranked === true && !search} />;
}

function RoundLoading({ progress, error, onRetry, onContinue }: {
  progress?: number;
  error?: string;
  onRetry?: () => void;
  onContinue?: () => void;
}) {
  return (
    <main className={styles.page}>
      <header><Link to="/" className={styles.logo}>Угадай кино</Link></header>
      <section className={styles.loading}>
        <h1>{error ? 'Загрузка прервана' : 'Готовим раунд'}</h1>
        {error ? <>
          <p role="alert">{error}</p>
          <Button onClick={onRetry ?? (() => window.location.reload())}>Повторить</Button>
          {onContinue && <Button variant="secondary" onClick={onContinue}>Играть как есть</Button>}
        </> : <>
          <progress aria-label="Подготовка раунда" max={100} value={progress} />
          <div className={styles.caption}>
            <span>{progress === undefined ? 'Подбираем вопросы' : 'Загружаем кадры и звук'}</span>
            {progress !== undefined && <strong>{progress}%</strong>}
          </div>
        </>}
      </section>
    </main>
  );
}

interface RoundProps { bank: Question[]; search: string; ranked: boolean }

function PrepareRound({ bank, search, ranked }: RoundProps) {
  const [round] = useState(() => buildRound(bank));
  const { urls, progress, failed, retry } = useRoundMedia(round);
  const [skip, setSkip] = useState(false);
  if (!urls) return <RoundLoading progress={progress} />;
  if (failed && !skip) return <RoundLoading error="Часть файлов не загрузилась. Попробуйте ещё раз или продолжите игру."
    onRetry={retry} onContinue={() => setSkip(true)} />;
  return <QuizRound bank={round} search={search} ranked={ranked} urls={urls} />;
}

function QuizRound({ bank, search, ranked, urls }: RoundProps & { urls: Map<string, string> }) {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(quizReducer, undefined, () =>
    createQuizState(bank, performance.now()),
  );

  const { questions, index, phase, deadline, answers, score } = state;
  const question = questions[index];
  const media = question.media;
  const prepared = media.kind === 'text' ? media : { ...media, src: urls.get(media.src) ?? media.src };
  const answer = phase === 'reveal' ? answers[index] : undefined;

  const handleSelect = useCallback(
    (option: string) => dispatch({ type: 'answer', option, now: performance.now() }),
    [],
  );
  const handleTimeout = useCallback(() => dispatch({ type: 'timeout' }), []);
  const handleNext = useCallback(() => dispatch({ type: 'next', now: performance.now() }), []);

  // Автопереход к следующему вопросу после показа правильного ответа.
  useEffect(() => {
    if (phase !== 'reveal') return;
    const id = window.setTimeout(handleNext, REVEAL_TIME_SEC * 1000);
    return () => window.clearTimeout(id);
  }, [phase, index, handleNext]);

  // Новый вопрос — возвращаемся к началу страницы, если игрок прокрутил вниз.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [index]);

  // Конец раунда — на экран результата.
  useEffect(() => {
    if (phase !== 'finished') return;
    const result: ResultState = {
      round: ranked && questions.length === ROUND_SIZE ? makeRoundId() : undefined,
      points: score,
      total: questions.length,
      items: questions.map((q, i) => ({
        question: q,
        selected: answers[i]?.selected ?? null,
        correct: answers[i]?.correct ?? false,
      })),
    };
    navigate({ pathname: '/result', search }, { replace: true, state: result });
  }, [phase, score, questions, answers, navigate, search, ranked]);

  // Ответ с клавиатуры: клавиши 1–4.
  useEffect(() => {
    if (phase !== 'answering' || question.format === 'input') return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= question.options.length) handleSelect(question.options[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, question, handleSelect]);

  if (phase === 'finished') return null;

  let revealStatus: RevealStatus = 'timeout';
  if (answer?.correct) revealStatus = 'correct';
  else if (answer?.selected) revealStatus = 'wrong';

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link to="/" className={styles.logo}>
          Угадай кино
        </Link>
        <div className={styles.meta}>
          <span className={styles.counter}>
            Вопрос <strong>{index + 1}</strong> / {questions.length}
          </span>
          <span className={styles.score}>Очки: {score}</span>
        </div>
      </header>

      {/* key по id: карточка пересоздаётся и плавно появляется на месте предыдущей. */}
      <section key={question.id} className={styles.card}>
        <div className={styles.prompt}>
          <span className={styles.badge}>{QUESTION_TYPE_LABELS[question.type]}</span>
          <h1 className={styles.question}>{QUESTION_TYPE_PROMPTS[question.type]}</h1>
        </div>

        <div className={styles.stage}>
          <QuestionMedia media={prepared} autoPlay />
          {phase === 'reveal' && (
            <RevealPanel
              status={revealStatus}
              title={question.correct}
              year={question.year}
              points={answer?.points ?? 0}
              durationSec={REVEAL_TIME_SEC}
              isLast={index === questions.length - 1}
              onNext={handleNext}
            />
          )}
        </div>

        {/* Слот таймера фиксированной высоты — после ответа место остаётся, вёрстка не сдвигается. */}
        <div className={styles.timerSlot}>
          {phase === 'answering' && (
            <Timer deadline={deadline} durationSec={answerTime(question)} onExpire={handleTimeout} />
          )}
        </div>

        {question.format === 'input' ? (
          <TitleAnswer disabled={phase !== 'answering'} onAnswer={handleSelect} />
        ) : <AnswerOptions
          options={question.options}
          correct={question.correct}
          selected={answer?.selected ?? null}
          revealed={phase === 'reveal'}
          onSelect={handleSelect}
        />}
      </section>
    </main>
  );
}

// getRandomValues работает и при открытии игры по HTTP в локальной сети.
function makeRoundId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function TitleAnswer({ disabled, onAnswer }: { disabled: boolean; onAnswer: (value: string) => void }) {
  const [title, setTitle] = useState('');
  const valid = normalizeTitle(title).length > 0;
  return (
    <form className={styles.entry} onSubmit={event => {
      event.preventDefault();
      if (valid && !disabled) onAnswer(title.trim());
    }}>
      <input aria-label="Название фильма" placeholder="Название фильма" enterKeyHint="send"
        autoComplete="off" maxLength={200} disabled={disabled} value={title}
        onChange={event => setTitle(event.target.value)} />
      <Button type="submit" disabled={!valid || disabled}>Ответить</Button>
    </form>
  );
}
