import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const roundId = /^[0-9a-f]{32}$/;
// Характерные корни ищем и внутри составных ников. Неоднозначные слова
// проверяем целиком, чтобы пропускать, например, «страхуй» и «Dickens».
const profanityRoots = /fuck|bullshit|пизд|хуйн|хуяр|хуев|ебан[уы]|ебать|бляд|блять/;
const profanityWords = /^(?:хуй|хуя|хуем|хуи|ебан(?:ый|ая|ое)|ебал[аи]?|бля|shit(?:ty|head|ting)?|bitch(?:es)?|cunt|dick|asshole)$/;

function hasProfanity(nickname) {
  const words = nickname.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').match(/\p{L}+/gu) ?? [];
  return words.some(word => profanityRoots.test(word) || profanityWords.test(word));
}

function openBoard(directory) {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, 'leaderboard.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY, round TEXT UNIQUE NOT NULL, nickname TEXT NOT NULL, points INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ranking ON attempts(points DESC, id ASC)`);
  const insert = db.prepare('INSERT INTO attempts(round, nickname, points) VALUES (?, ?, ?) ON CONFLICT(round) DO NOTHING');
  const top = db.prepare('SELECT id, nickname, points FROM attempts ORDER BY points DESC, id ASC LIMIT 10');
  const own = db.prepare(`SELECT a.id, a.nickname, a.points,
    1 + (SELECT COUNT(*) FROM attempts b WHERE b.points > a.points OR (b.points = a.points AND b.id < a.id)) AS place
    FROM attempts a WHERE a.round = ?`);
  return {
    insert, close: () => db.close(),
    read: round => ({ leaders: top.all().map((row, i) => ({ ...row, place: i + 1 })), own: own.get(round) ?? null }),
  };
}

export function leaderboardPlugin(directory) {
  function configure(server) {
    let board;
    server.httpServer?.once('close', () => board?.close());
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/api/leaderboard') return next();
      const send = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(value));
      };
      try {
        board ??= openBoard(directory);
        if (req.method === 'GET') return send(200, board.read(url.searchParams.get('round')));
        if (req.method !== 'POST') return send(405, { error: 'Метод не поддерживается.' });
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415, { error: 'Ожидается JSON.' });
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4096) return send(413, { error: 'Слишком большой запрос.' });
          chunks.push(chunk);
        }
        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString()); }
        catch { return send(400, { error: 'Некорректный JSON.' }); }
        const { round, points, nickname } = body ?? {};
        if (typeof round !== 'string' || !roundId.test(round) || !Number.isInteger(points) || points < 0 || points > 1500)
          return send(400, { error: 'Некорректный результат.' });
        if (typeof nickname !== 'string' || !nickname.trim() || nickname.trim().length > 24)
          return send(400, { error: 'Введите никнейм длиной от 1 до 24 символов.' });
        if (hasProfanity(nickname))
          return send(400, { error: 'Выберите никнейм без мата.' });
        board.insert.run(round, nickname.trim(), points);
        send(200, board.read(round));
      } catch (error) {
        console.error('Leaderboard:', error);
        send(500, { error: 'Не удалось открыть таблицу лидеров.' });
      }
    });
  }
  return { name: 'leaderboard', configureServer: configure, configurePreviewServer: configure };
}
