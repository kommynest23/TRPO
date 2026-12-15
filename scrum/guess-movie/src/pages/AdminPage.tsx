import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { useQuestionBank } from '../game/useQuestionBank';
import { DIFFICULTY_LABELS, GENRE_LABELS, QUESTION_TYPE_LABELS, type Question } from '../types/question';
import { QuestionForm } from './QuestionForm';
import styles from './AdminPage.module.css';

export function AdminPage() {
  const { bank, setBank, status } = useQuestionBank();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [editing, setEditing] = useState<Question | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const sessionUrl = '/api/editor/session';
  useEffect(() => {
    const controller = new AbortController();
    fetch(sessionUrl, { signal: controller.signal }).then(async r => {
      if (!r.ok) throw new Error();
      const session = await r.json();
      if (!controller.signal.aborted) setAuthenticated(session.authenticated);
    }).catch(() => {
      if (!controller.signal.aborted) { setAuthenticated(false); setError('Не удалось проверить вход.'); }
    });
    return () => controller.abort();
  }, []);

  async function request<T = unknown>(url: string, init: RequestInit, success: (data: T) => void) {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(url, init);
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) setAuthenticated(false);
        setError(data.error || 'Не удалось выполнить операцию.');
      } else success(data);
    } catch { setError('Ошибка связи с сервером. Попробуйте ещё раз.'); }
    finally { setBusy(false); }
  }
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get('password');
    void request(sessionUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) },
      () => setAuthenticated(true));
  }
  function save(data: FormData) {
    const existing = editing && editing !== 'new' ? editing : null;
    void request<Question>(existing ? '/api/questions/' + existing.id : '/api/questions', { method: existing ? 'PUT' : 'POST', body: data }, saved => {
      setBank(rows => existing ? (rows ?? []).map(q => q.id === saved.id ? saved : q) : [...(rows ?? []), saved]);
      setEditing(null); setNotice('Вопрос сохранён.');
    });
  }
  function remove(q: Question) {
    if (!window.confirm(`Удалить вопрос по фильму «${q.correct}»?`)) return;
    void request('/api/questions/' + q.id, { method: 'DELETE' }, () => {
      setBank(rows => (rows ?? []).filter(row => row.id !== q.id));
      setNotice('Вопрос удалён.');
    });
  }
  function open(q: typeof editing) { setEditing(q); setNotice(''); setError(''); }
  return <main className={styles.page}>
    <Link to="/">← На главную</Link>
    <header className={styles.bar}><h1>Панель редактора</h1>
      {authenticated && <Button variant="secondary" disabled={busy} onClick={() =>
        void request(sessionUrl, { method: 'DELETE' }, () => { setAuthenticated(false); setEditing(null); })}>Выйти</Button>}
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {authenticated === null ? <p>Проверяем вход…</p> : !authenticated ?
      <form className={styles.card} onSubmit={login}>
        <label>Пароль редактора<input name="password" type="password" autoComplete="current-password" required /></label>
        <Button type="submit" disabled={busy}>Войти</Button>
      </form> : editing ?
      <QuestionForm key={editing === 'new' ? 'new' : editing.id} question={editing === 'new' ? undefined : editing}
        busy={busy} onSave={save} onCancel={() => open(null)} /> :
      <>
        <div className={styles.bar}><h2>Банк вопросов{bank && ` · ${bank.length}`}</h2>
          <Button disabled={!bank || busy} onClick={() => open('new')}>Добавить вопрос</Button></div>
        {status && <p role="status">{status}</p>}
        {bank?.length === 0 && <p>В банке пока нет вопросов.</p>}
        <ul className={styles.list}>{bank?.map(q => <li key={q.id}>
          <div><strong>{q.correct}</strong> · {q.year}
            <small>{QUESTION_TYPE_LABELS[q.type]} · {GENRE_LABELS[q.genre]} · {DIFFICULTY_LABELS[q.difficulty]}
              {' · '}{q.format === 'input' ? 'Свободный ввод' : 'Выбор ответа'}</small></div>
          <div className={styles.actions}>
            <Button variant="secondary" disabled={busy} onClick={() => open(q)}>Редактировать</Button>
            <Button variant="secondary" disabled={busy} onClick={() => remove(q)}>Удалить</Button>
          </div>
        </li>)}</ul>
      </>}
  </main>;
}
