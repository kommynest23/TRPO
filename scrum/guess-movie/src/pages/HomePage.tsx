import { Link, useNavigate } from 'react-router-dom';
import { useQuestionBank } from '../game/useQuestionBank';
import { Button } from '../components/Button';
import { Leaderboard } from '../components/Leaderboard';
import { ScoringRules } from '../components/ScoringRules';
import { ANSWER_TIME_SEC, INPUT_TIME_SEC, ROUND_SIZE } from '../game/quiz';
import { QUESTION_TYPE_LABELS } from '../types/question';
import styles from './HomePage.module.css';

const TYPE_ICONS = { frame: '🎞', poster: '🖼', quote: '💬', soundtrack: '♫' } as const;

export function HomePage() {
  const navigate = useNavigate();
  const { bank, status } = useQuestionBank();

  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}>Кино-викторина</p>
      <h1 className={styles.title}>Угадай кино</h1>
      <p className={styles.lead}>
        {ROUND_SIZE} вопросов вперемешку: кадры, постеры, цитаты и саундтреки.
        На выбор ответа — {ANSWER_TIME_SEC} секунд, на ввод названия — {INPUT_TIME_SEC}.
      </p>

      <ScoringRules />

      <div className={styles.actions}>
        <Button size="lg" disabled={!bank || bank.length < ROUND_SIZE} onClick={() => navigate('/play', { state: { ranked: true } })} autoFocus>
          ▶ Играть
        </Button>
        <Button size="lg" variant="secondary" onClick={() => navigate('/catalog')}>
          Каталог викторин
        </Button>
      </div>
      {status && <p role="status">{status}</p>}
      {bank && bank.length < ROUND_SIZE && <p>Для рейтинговой игры не хватает вопросов: {ROUND_SIZE - bank.length}.</p>}

      <Leaderboard />
      <ul className={styles.types}>
        {(Object.keys(QUESTION_TYPE_LABELS) as (keyof typeof QUESTION_TYPE_LABELS)[]).map((type) => (
          <li key={type} className={styles.type}>
            <span aria-hidden="true">{TYPE_ICONS[type]}</span> {QUESTION_TYPE_LABELS[type]}
          </li>
        ))}
      </ul>
      <Link to="/admin" className={styles.editorLink}>Для редактора</Link>
    </main>
  );
}
