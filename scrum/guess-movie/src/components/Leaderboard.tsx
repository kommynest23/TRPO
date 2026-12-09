import { useEffect, useState, type FormEvent } from 'react';
import { Button } from './Button';
import styles from './Leaderboard.module.css';

interface Entry { id: number; place: number; nickname: string; points: number }
interface Board { leaders: Entry[]; own: Entry | null }

export function Leaderboard({ round, points }: { round?: string; points?: number }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [nickname, setNickname] = useState(() => {
    try { return localStorage.getItem('quiz-nickname') ?? ''; } catch { return ''; }
  });

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    const query = round ? '?' + new URLSearchParams({ round }) : '';
    fetch('/api/leaderboard' + query, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<Board>;
      })
      .then(data => { if (!controller.signal.aborted) setBoard(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Не удалось загрузить рейтинг.'); });
    return () => controller.abort();
  }, [round, retry]);

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!nickname.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/leaderboard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ round, points, nickname: nickname.trim() }),
      });
      if (response.status === 400) {
        const { error } = await response.json();
        if (typeof error === 'string') {
          setError(error);
          return;
        }
      }
      if (!response.ok) throw new Error();
      setBoard(await response.json() as Board);
      try { localStorage.setItem('quiz-nickname', nickname.trim()); } catch { /* Хранилище браузера может быть отключено. */ }
    } catch { setError('Не удалось сохранить результат. Попробуйте ещё раз.'); }
    finally { setSaving(false); }
  }

  const rows = board?.leaders ?? [];
  const own = board?.own;
  return (
    <section className={styles.panel} aria-labelledby="ranking-title">
      <h2 id="ranking-title">Топ-10 смешанной викторины</h2>
      {board && round && !own && (
        <form onSubmit={publish} className={styles.form}>
          <label>Никнейм<input required maxLength={24} value={nickname} onChange={e => setNickname(e.target.value)} /></label>
          <Button type="submit" disabled={saving || !nickname.trim()}>{saving ? 'Сохраняем…' : 'Добавить в таблицу'}</Button>
        </form>
      )}
      {error && <p role="alert">{error} {!board && <Button variant="secondary" onClick={() => setRetry(n => n + 1)}>Повторить</Button>}</p>}
      {!board && !error && <p role="status">Загружаем рейтинг…</p>}
      {board && !rows.length && <p>Здесь появятся результаты первых игроков.</p>}
      {own && <p role="status">Ваше место — {own.place}. Очки — {own.points}.</p>}
      {rows.length > 0 && <table>
        <thead><tr><th>Место</th><th>Никнейм</th><th>Очки</th></tr></thead>
        <tbody>{(own && own.place > 10 ? [...rows, own] : rows).map(entry => (
          <tr key={entry.id} className={entry.id === own?.id ? styles.current : undefined}>
            <td>{entry.place}</td><td>{entry.nickname}</td><td>{entry.points}</td>
          </tr>
        ))}</tbody>
      </table>}
    </section>
  );
}
