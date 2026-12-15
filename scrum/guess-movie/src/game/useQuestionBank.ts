import { useEffect, useState } from 'react';
import type { Question } from '../types/question';

export function useQuestionBank() {
  const [bank, setBank] = useState<Question[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/questions', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(data => { if (!controller.signal.aborted) setBank(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Не удалось загрузить вопросы. Обновите страницу.'); });
    return () => controller.abort();
  }, []);
  return { bank, setBank, error, status: error || (bank === null ? 'Загружаем вопросы…' : '') };
}
