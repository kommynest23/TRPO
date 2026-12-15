import { useRef, useState, type FormEvent } from 'react';
import { Button } from '../components/Button';
import { QuestionMedia } from '../components/QuestionMedia';
import { DIFFICULTY_LABELS, GENRE_LABELS, QUESTION_TYPE_LABELS, type Question, type QuestionType } from '../types/question';
import styles from './AdminPage.module.css';

interface Props {
  question?: Question;
  busy: boolean;
  onSave: (data: FormData) => void;
  onCancel: () => void;
}

export function QuestionForm({ question, busy, onSave, onCancel }: Props) {
  const [type, setType] = useState<QuestionType>(question?.type ?? 'quote');
  const media = question?.media;
  const [typed, setTyped] = useState(question?.format === 'input');
  const [aliases, setAliases] = useState(() =>
    (question?.aliases?.length ? question.aliases : ['']).map((value, id) => ({ id, value })),
  );
  const nextId = useRef(aliases.length);
  const kind = type === 'soundtrack' ? 'audio' : 'image';
  const keepMedia = media?.kind === kind;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const options = fields.getAll('option');
    const data = new FormData();
    data.set('question', JSON.stringify({
      type, genre: fields.get('genre'), difficulty: fields.get('difficulty'), year: Number(fields.get('year')),
      format: typed ? 'input' : 'choice', options, text: fields.get('quote'),
      correct: typed ? fields.get('title') : options[Number(fields.get('answer'))],
      aliases: fields.getAll('aliases').map(value => String(value).trim()).filter(Boolean),
    }));
    const file = fields.get('file');
    if (file instanceof File && file.name) data.set('file', file);
    onSave(data);
  }
  return <form className={styles.card} onSubmit={submit}>
    <h2>{question ? 'Редактировать вопрос' : 'Новый вопрос'}</h2>
    <div className={styles.fields}>
      <label>Тип вопроса<select value={type} onChange={e => setType(e.target.value as QuestionType)}>
        {Object.entries(QUESTION_TYPE_LABELS).map(([v, label]) => <option value={v} key={v}>{label}</option>)}
      </select></label>
      <label>Жанр<select name="genre" defaultValue={question?.genre}>
        {Object.entries(GENRE_LABELS).map(([v, label]) => <option value={v} key={v}>{label}</option>)}
      </select></label>
      <label>Сложность<select name="difficulty" defaultValue={question?.difficulty}>
        {Object.entries(DIFFICULTY_LABELS).map(([v, label]) => <option value={v} key={v}>{label}</option>)}
      </select></label>
      <label>Год выхода<input type="number" name="year" required min={1} max={9999} defaultValue={question?.year} /></label>
    </div>
    {type === 'quote' ? <label>Текст цитаты<textarea name="quote" required maxLength={2000} defaultValue={media?.kind === 'text' ? media.text : ''} /></label> :
      <div key={kind}>
        {keepMedia && <QuestionMedia media={media} />}
        <label>{keepMedia ? 'Заменить файл' : 'Загрузить файл'} ({kind === 'audio' ? 'MP3' : 'JPG, PNG'}, до 8 МБ)
          <input type="file" name="file" required={!keepMedia} accept={kind === 'audio' ? 'audio/mpeg,.mp3' : 'image/jpeg,image/png'} />
        </label>
      </div>}
    <label>Формат ответа
      <select value={typed ? 'input' : 'choice'} onChange={event => setTyped(event.target.value === 'input')}>
        <option value="choice">Выбор из четырёх вариантов</option>
        <option value="input">Свободный ввод</option>
      </select>
    </label>
    <fieldset hidden={!typed} disabled={!typed}>
      <legend>Свободный ввод</legend>
      <label>Правильное название фильма<input name="title" required maxLength={200} defaultValue={question?.correct} /></label>
      <p>Другие допустимые ответы</p>
      {aliases.map(({ id, value }, index) => (
        <div className={styles.answer} key={id}>
          <input name="aliases" maxLength={200} defaultValue={value}
            aria-label={`Допустимый ответ ${index + 1}`} placeholder="Другой вариант названия" />
          <Button variant="secondary" aria-label={`Удалить ответ ${index + 1}`}
            onClick={() => setAliases(aliases.filter(alias => alias.id !== id))}>×</Button>
        </div>
      ))}
      <Button variant="secondary" onClick={() => setAliases([...aliases, { id: nextId.current++, value: '' }])}>
        + Добавить ответ
      </Button>
    </fieldset>
    <fieldset hidden={typed} disabled={typed}><legend>Варианты ответа</legend>
      <p>Отметьте правильный ответ.</p>
      {[0, 1, 2, 3].map(i => <div key={i} className={styles.answer}>
        <input type="radio" name="answer" required value={i} aria-label={`Правильный вариант ${i + 1}`}
          defaultChecked={question?.options.length ? question.options[i] === question.correct : i === 0} />
        <input name="option" required maxLength={200} aria-label={`Вариант ${i + 1}`} placeholder={`Название фильма ${i + 1}`} defaultValue={question?.options[i] ?? (i === 0 ? question?.correct : '')} />
      </div>)}
    </fieldset>
    <div className={styles.actions}><Button type="submit" disabled={busy}>Сохранить</Button>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>Отмена</Button></div>
  </form>;
}
