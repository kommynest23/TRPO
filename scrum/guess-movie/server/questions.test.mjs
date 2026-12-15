import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { questionsPlugin } from './questions.mjs';
import { DatabaseSync } from 'node:sqlite';
import { FILTER_OPTIONS } from '../src/types/question';
import { QUESTIONS } from '../src/data/questions';
import { filterQuestions } from '../src/game/filters';
import { buildRound } from '../src/game/quiz';

const draft = { ...QUESTIONS[0], text: 'Тестовая цитата', year: 2001 };
let directory, server, origin, cookie;
const fetchApi = (path, init) => fetch(origin + path, init);
async function start(seed = [QUESTIONS[0]]) {
  server = await createServer({ configFile: false, plugins: [questionsPlugin(directory, seed, FILTER_OPTIONS, 'test-only')],
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  await server.listen();
  origin = server.resolvedUrls.local[0] + 'api/';
}
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'quiz-editor-'));
  cookie = '';
  await start();
});
afterEach(async () => {
  await server.close();
  await rm(directory, { recursive: true });
});
function login(password) {
  return fetchApi('editor/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
}
async function authenticate() {
  const res = await login('test-only');
  expect(res.status).toBe(200);
  cookie = res.headers.get('set-cookie').split(';')[0];
}
function save(question, id, file) {
  const form = new FormData();
  form.set('question', JSON.stringify(question));
  if (file) form.set('file', new Blob([file]), 'media');
  return fetchApi(id ? 'questions/' + id : 'questions', { method: id ? 'PUT' : 'POST', headers: { cookie }, body: form });
}
const bank = async () => (await fetchApi('questions')).json();
const remove = id => fetchApi('questions/' + id, { method: 'DELETE', headers: { cookie } });

test('обновление старого банка сохраняет изменения и удаления редактора', async () => {
  await server.close();
  const seed = QUESTIONS.filter(q => q.format === 'input').slice(0, 3);
  const db = new DatabaseSync(join(directory, 'questions.sqlite'));
  db.exec('CREATE TABLE questions(id TEXT PRIMARY KEY, body TEXT NOT NULL)');
  for (const q of seed.slice(0, 2)) {
    const original = { ...q, format: undefined, aliases: undefined };
    if (q === seed[1]) original.year = 1995;
    db.prepare('INSERT INTO questions VALUES (?, ?)').run(q.id, JSON.stringify(original));
  }
  db.close();
  await start(seed);
  const rows = await bank();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toEqual(seed[0]);
  expect(rows[1].year).toBe(1995);
  expect(rows[1].format).toBeUndefined();
});

test('сохраняет свободный ввод без вариантов и проверяет допустимые названия', async () => {
  await authenticate();
  const typed = { ...draft, format: 'input', options: [], aliases: ['Brat 2'] };
  const created = await (await save(typed)).json();
  expect(created).toMatchObject({ format: 'input', options: [], aliases: ['Brat 2'] });
  expect((await save({ ...typed, aliases: ['...'] }, created.id)).status).toBe(400);
  expect((await save(draft, created.id)).status).toBe(200);
  expect((await bank()).find(q => q.id === created.id).format).toBe('choice');
});

test('изменения доступны только во время сессии редактора', async () => {
  expect((await bank()).length).toBe(1);
  expect((await login('wrong')).status).toBe(401);
  expect((await save(draft)).status).toBe(401);
  expect((await remove(draft.id)).status).toBe(401);
  await authenticate();
  expect(await (await fetchApi('editor/session', { headers: { cookie } })).json()).toEqual({ authenticated: true });
  await fetchApi('editor/session', { method: 'DELETE', headers: { cookie } });
  expect((await save(draft, draft.id)).status).toBe(401);
});

test('добавление, фильтры, смешанный раунд, редактирование и пустой банк после перезапуска', async () => {
  await authenticate();
  const added = await (await save(draft)).json();
  const snapshot = buildRound(await bank());
  expect(snapshot.map(q => q.id)).toContain(added.id);
  const updated = { ...draft, genre: 'fantasy', correct: draft.options[1] };
  expect((await save(updated, added.id)).status).toBe(200);
  expect(filterQuestions(await bank(), { genre: 'fantasy' })).toMatchObject([{ id: added.id, correct: updated.correct }]);
  expect(snapshot.find(q => q.id === added.id).correct).toBe(draft.correct);
  expect((await save({ ...draft, options: ['A', 'a', 'B', 'C'], correct: 'A' })).status).toBe(400);
  for (const q of await bank()) expect((await remove(q.id)).status).toBe(200);
  await server.close();
  await start();
  expect(await bank()).toEqual([]);
});

test('проверяет тип медиа, сохраняет файл при правке и отдаёт его начатому раунду', async () => {
  await authenticate();
  const image = await readFile(new URL('../public/media/frames/matrix.jpg', import.meta.url));
  const audio = await readFile(new URL('../public/media/soundtracks/pirates.mp3', import.meta.url));
  for (const [type, bytes, mime] of [['poster', image, 'image/jpeg'], ['soundtrack', audio, 'audio/mpeg']]) {
    const q = { ...draft, type };
    expect((await save(q)).status).toBe(400);
    expect((await save(q, undefined, type === 'poster' ? audio : image)).status).toBe(400);
    const created = await (await save(q, undefined, bytes)).json();
    const updated = await (await save({ ...q, year: 2020 }, created.id)).json();
    expect(updated.media.src).toBe(created.media.src);
    await remove(created.id);
    const media = await fetch(new URL(created.media.src, origin));
    expect(media.headers.get('content-type')).toBe(mime);
    expect(Buffer.from(await media.arrayBuffer()).equals(bytes)).toBe(true);
  }
});
