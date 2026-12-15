import {
  BASE_POINTS,
  MAX_SPEED_BONUS,
  SPEED_BONUS_GRACE_SEC,
} from '../game/quiz';
import styles from './ScoringRules.module.css';


export function ScoringRules() {
  return (
    <aside className={styles.rules} aria-label="Как начисляются очки">
      <p>
        За верный ответ — <strong>{BASE_POINTS} очков + до {MAX_SPEED_BONUS} за скорость</strong>.
        {' '}За ошибку или пропуск — 0.
      </p>
      <p>
        Первые {SPEED_BONUS_GRACE_SEC} секунды бонус составляет {MAX_SPEED_BONUS} очков.
        Затем он равномерно уменьшается до нуля за оставшиеся 13 секунд при выборе ответа
        или за 28 секунд при вводе названия.
      </p>
    </aside>
  );
}
