import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';

const fileLimit = 8 * 1024 * 1024;
const sessionSeconds = 8 * 3600;

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function openBank(directory, seed) {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, 'questions.sqlite'));
  try {
    db.exec('BEGIN IMMEDIATE');
    // Создаём и наполняем таблицу одной транзакцией, включая случай пустого банка.
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='questions'").get()) {
      db.exec('CREATE TABLE questions(id TEXT PRIMARY KEY, body TEXT NOT NULL)');
      const insert = db.prepare('INSERT INTO questions VALUES (?, ?)');
      for (const q of seed) insert.run(q.id, JSON.stringify(q));
    }
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      // Переводим только исходные вопросы, которые редактор ещё не менял.
      const read = db.prepare('SELECT body FROM questions WHERE id=?');
      const update = db.prepare('UPDATE questions SET body=? WHERE id=?');
      for (const q of seed) {
        if (q.format !== 'input') continue;
        const row = read.get(q.id);
        const original = { ...q };
        delete original.format;
        delete original.aliases;
        if (row && isDeepStrictEqual(JSON.parse(row.body), original)) update.run(JSON.stringify(q), q.id);
      }
      db.exec('PRAGMA user_version = 1');
    }
    db.exec('CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, mime TEXT NOT NULL, content BLOB NOT NULL); COMMIT');
    return db;
  } catch (error) { db.close(); throw error; }
}

async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new ApiError(413, 'Превышен допустимый размер запроса.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function detectMime(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 0xe6) === 0xe2)) return 'audio/mpeg';
}

function clean(value, max) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > max) throw new ApiError(400, 'Заполните текстовые поля и проверьте длину текста.');
  return text;
}

async function readQuestion(req, choices) {
  const headers = { 'Content-Type': req.headers['content-type'] ?? '' };
  const raw = await body(req, fileLimit + 65536);
  let form, input;
  try {
    form = await new Response(raw, { headers }).formData();
    input = JSON.parse(form.get('question'));
  } catch { throw new ApiError(400, 'Некорректная форма вопроса.'); }
  if (!input || !Object.entries(choices).every(([key, options]) => typeof input[key] === 'string' && Object.hasOwn(options, input[key])))
    throw new ApiError(400, 'Выберите тип, жанр и сложность.');
  const { type, genre, difficulty, year } = input;
  if (!Number.isInteger(year) || year < 1 || year > 9999) throw new ApiError(400, 'Укажите корректный год фильма.');
  const { format = 'choice' } = input;
  const correct = clean(input.correct, 200);
  let options = [];
  let aliases = [];
  if (format === 'input') {
    const alternatives = input.aliases ?? [];
    if (!Array.isArray(alternatives)) throw new ApiError(400, 'Проверьте список допустимых ответов.');
    aliases = alternatives.map(value => clean(value, 200));
    if ([correct, ...aliases].some(title => !/[\p{L}\p{N}]/u.test(title)))
      throw new ApiError(400, 'Название должно содержать буквы или цифры.');
  } else if (format === 'choice') {
    if (!Array.isArray(input.options) || input.options.length !== 4) throw new ApiError(400, 'Укажите четыре ответа.');
    options = input.options.map(option => clean(option, 200));
    if (!options.includes(correct) || new Set(options.map(s => s.toLowerCase())).size !== 4)
      throw new ApiError(400, 'Введите четыре разных ответа и отметьте правильный.');
  } else throw new ApiError(400, 'Выберите формат ответа.');
  const file = form.get('file');
  let upload;
  if (file) {
    if (typeof file === 'string' || file.size > fileLimit) throw new ApiError(400, 'Максимальный размер файла — 8 МБ.');
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = detectMime(bytes);
    if (!mime || type === 'quote' || (type === 'soundtrack') !== mime.startsWith('audio/'))
      throw new ApiError(400, 'Для изображения выберите JPG или PNG, для звука — MP3.');
    upload = { bytes, mime };
  }
  const text = type === 'quote' ? clean(input.text, 2000) : undefined;
  return { fields: { type, genre, difficulty, year, correct, options, format, aliases }, text, upload };
}

export function questionsPlugin(directory, seed, choices, password = process.env.EDITOR_PASSWORD) {
  function configure(server) {
    let db;
    const sessions = new Map();
    const digest = value => createHash('sha256').update(value).digest();
    server.httpServer?.once('close', () => db?.close());
    server.middlewares.use(async (req, res, next) => {
      const path = req.url.split('?')[0];
      const sessionPath = path === '/api/editor/session';
      const collection = path === '/api/questions';
      const item = /^\/api\/questions\/([\w-]+)$/.exec(path);
      const media = /^\/api\/question-media\/([\w-]+)$/.exec(path);
      if (!sessionPath && !collection && !item && !media) return next();
      const send = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(data));
      };
      try {
        const method = req.method;
        if (method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
          throw new ApiError(403, 'Запрос с другого сайта запрещён.');
        const token = /(?:^|;\s*)quiz_editor=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1];
        const authenticated = sessions.get(token) > Date.now();
        if (sessionPath) {
          const cookie = (value, age) => res.setHeader('Set-Cookie',
            `quiz_editor=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${age}${req.socket.encrypted ? '; Secure' : ''}`);
          if (method === 'GET') return send(200, { authenticated });
          if (method === 'DELETE') {
            sessions.delete(token); cookie('', 0);
            return send(200, { authenticated: false });
          }
          if (method !== 'POST') throw new ApiError(405, 'Метод не поддерживается.');
          if (!password) throw new ApiError(503, 'Для входа задайте EDITOR_PASSWORD при запуске сервера.');
          if (req.headers['content-type'] !== 'application/json') throw new ApiError(415, 'Ожидается JSON.');
          const raw = await body(req, 4096);
          let supplied;
          try { supplied = JSON.parse(raw)?.password; } catch { throw new ApiError(400, 'Некорректный запрос.'); }
          if (typeof supplied !== 'string' || !timingSafeEqual(digest(password), digest(supplied)))
            throw new ApiError(401, 'Неверный пароль.');
          for (const [key, expires] of sessions) if (expires <= Date.now()) sessions.delete(key);
          const fresh = randomBytes(32).toString('hex');
          sessions.set(fresh, Date.now() + sessionSeconds * 1000);
          cookie(fresh, sessionSeconds);
          return send(200, { authenticated: true });
        }
        db ??= openBank(directory, seed);
        if (collection && method === 'GET')
          return send(200, db.prepare('SELECT body FROM questions ORDER BY rowid').all().map(row => JSON.parse(row.body)));
        if (media && method === 'GET') {
          const row = db.prepare('SELECT mime, content FROM media WHERE id=?').get(media[1]);
          if (!row) throw new ApiError(404, 'Файл не найден.');
          res.writeHead(200, { 'Content-Type': row.mime, 'Content-Length': row.content.length, 'X-Content-Type-Options': 'nosniff' });
          return res.end(Buffer.from(row.content));
        }
        if (!authenticated) throw new ApiError(401, 'Войдите как редактор.');
        if (item && method === 'DELETE') {
          const removed = db.prepare('DELETE FROM questions WHERE id=?').run(item[1]);
          if (!removed.changes) throw new ApiError(404, 'Вопрос уже удалён.');
          return send(200, { deleted: true });
        }
        if (!(collection && method === 'POST' || item && method === 'PUT')) throw new ApiError(405, 'Метод не поддерживается.');
        const { fields, text, upload } = await readQuestion(req, choices);
        const id = item?.[1] ?? randomUUID();
        const previous = item && db.prepare('SELECT body FROM questions WHERE id=?').get(id);
        if (item && !previous) throw new ApiError(404, 'Вопрос уже удалён.');
        const asset = upload && randomUUID();
        let content;
        if (fields.type === 'quote') content = { kind: 'text', text };
        else {
          const kind = fields.type === 'soundtrack' ? 'audio' : 'image';
          const oldMedia = previous && JSON.parse(previous.body).media;
          if (!asset && oldMedia?.kind !== kind) throw new ApiError(400, 'Загрузите файл для вопроса.');
          const src = asset ? '/api/question-media/' + asset : oldMedia.src;
          content = kind === 'audio' ? { kind, src } : { kind, src, alt: fields.type === 'frame' ? 'Кадр из фильма' : 'Постер фильма' };
        }
        const question = { id, ...fields, media: content };
        db.exec('BEGIN IMMEDIATE');
        try {
          if (asset) db.prepare('INSERT INTO media VALUES (?, ?, ?)').run(asset, upload.mime, upload.bytes);
          if (item) db.prepare('UPDATE questions SET body=? WHERE id=?').run(JSON.stringify(question), id);
          else db.prepare('INSERT INTO questions VALUES (?, ?)').run(id, JSON.stringify(question));
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
        send(item ? 200 : 201, question);
      } catch (error) {
        if (!(error instanceof ApiError)) console.error('Questions:', error);
        send(error.status ?? 500, { error: error instanceof ApiError ? error.message : 'Не удалось обработать запрос.' });
      }
    });
  }
  return { name: 'question-bank', configureServer: configure, configurePreviewServer: configure };
}
