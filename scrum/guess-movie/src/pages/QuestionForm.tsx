import { useState, type FormEvent } from 'react';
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
  const kind = type === 'soundtrack' ? 'audio' : 'image';
  const keepMedia = media?.kind === kind;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const options = fields.getAll('option');
    const data = new FormData();
    data.set('question', JSON.stringify({
      type, genre: fields.get('genre'), difficulty: fields.get('difficulty'), year: Number(fields.get('year')),
      options, correct: options[Number(fields.get('answer'))], text: fields.get('quote'),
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
    <fieldset><legend>Варианты ответа</legend>
      <p>Отметьте правильный ответ.</p>
      {[0, 1, 2, 3].map(i => <div key={i} className={styles.answer}>
        <input type="radio" name="answer" required value={i} aria-label={`Правильный вариант ${i + 1}`}
          defaultChecked={question ? question.options[i] === question.correct : i === 0} />
        <input name="option" required maxLength={200} aria-label={`Вариант ${i + 1}`} placeholder={`Название фильма ${i + 1}`} defaultValue={question?.options[i]} />
      </div>)}
    </fieldset>
    <div className={styles.actions}><Button type="submit" disabled={busy}>Сохранить</Button>
      <Button variant="secondary" disabled={busy} onClick={onCancel}>Отмена</Button></div>
  </form>;
}
