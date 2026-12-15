import { useEffect, useState } from 'react';
import { BASE_POINTS, MAX_SPEED_BONUS } from '../game/quiz';
import { Button } from './Button';
import styles from './ResultCard.module.css';

interface Score {
  correct: number;
  total: number;
  points: number;
}

function drawCard({ correct, total, points }: Score) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext('2d')!;
  const gold = '#f2b43c';
  const cream = '#fff6e3';
  const background = ctx.createRadialGradient(540, 100, 0, 540, 100, 980);
  background.addColorStop(0, '#423122');
  background.addColorStop(1, '#100f16');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.fillStyle = gold;
  for (let x = 35; x < 1080; x += 64) {
    ctx.fillRect(x, 32, 24, 32);
    ctx.fillRect(x, 1016, 24, 32);
  }
  ctx.textAlign = 'center';
  function line(text: string, y: number, font: string, color = cream) {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(text, 540, y, 980);
  }
  line('Угадай кино', 206, 'bold 98px Georgia, serif');
  line(`${correct} / ${total}`, 465, 'bold 240px Georgia, serif', gold);
  line('ВЕРНЫХ ОТВЕТОВ', 585, 'bold 36px Arial');
  ctx.fillStyle = '#725731';
  ctx.fillRect(140, 637, 800, 2);
  line(`Очки: ${points} из ${total * (BASE_POINTS + MAX_SPEED_BONUS)}`, 744, 'bold 62px Arial');
  line(`Бонус за скорость: +${points - correct * BASE_POINTS}`, 821, '44px Arial', gold);
  line('Сыграем ещё?', 950, 'italic 54px Georgia, serif');
  return canvas;
}

export function ResultCard({ correct, total, points }: Score) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<{ file: File; url: string }>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    let url = '';
    drawCard({ correct, total, points }).toBlob(blob => {
      if (!active) return;
      if (!blob) return setError('Не удалось создать изображение.');
      const file = new File([blob], 'ugaday-kino.png', { type: 'image/png' });
      url = URL.createObjectURL(file);
      setCard({ file, url });
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, correct, total, points]);

  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
    } catch (reason) {
      if (!(reason instanceof Error && reason.name === 'AbortError'))
        setError('Не удалось отправить картинку. Скачайте PNG и отправьте его вручную.');
    }
  }
  return (
    <div className={styles.card}>
      <Button variant="secondary" aria-expanded={open} onClick={() => {
        setError('');
        setCard(undefined);
        setOpen(!open);
      }}>{open ? 'Скрыть карточку' : 'Поделиться результатом'}</Button>
      {open && card && <>
        <img src={card.url} alt={`Угадай кино. Верных ответов: ${correct} из ${total}. Очки: ${points}.`} />
        <div className={styles.actions}>
          <a download={card.file.name} href={card.url}>Скачать PNG</a>
          {navigator.canShare?.({ files: [card.file] }) &&
            <Button onClick={() => share(card.file)}>Отправить</Button>}
        </div>
      </>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
