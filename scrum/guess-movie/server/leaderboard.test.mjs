import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'vite';
import { expect, test } from 'vitest';
import { leaderboardPlugin } from './leaderboard.mjs';

test('общий рейтинг хранит отдельные попытки и сохраняет порядок после перезапуска', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'quiz-ranking-'));
  async function start() {
    const server = await createServer({
      configFile: false, plugins: [leaderboardPlugin(directory)],
      server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    await server.listen();
    return server;
  }
  let server;
  const url = () => server.resolvedUrls.local[0] + 'api/leaderboard';
  const id = () => randomBytes(16).toString('hex');
  const post = (round, points, nickname = 'Киноман') => fetch(url(), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ round, points, nickname }),
  });
  try {
    server = await start();
    expect(await (await fetch(url())).json()).toEqual({ leaders: [], own: null });
    const round = id();
    const first = await (await post(round, 100)).json();
    expect(first.own.place).toBe(1);
    expect(await (await post(round, 150)).json()).toEqual(first);
    expect((await (await post(id(), 100)).json()).own.place).toBe(2);
    for (let n = 0; n < 10; n++) await post(id(), 1500);
    expect((await post(id(), 1501)).status).toBe(400);
    expect((await post(id(), 0, '   ')).status).toBe(400);
    const correctedRound = id();
    for (const nickname of ['Кино_ХУЙ42', 'ЁБАНЫЙ', 'movie_FuCk', 'SHIT99']) {
      const rejected = await post(correctedRound, 0, nickname);
      expect(rejected.status).toBe(400);
      expect((await rejected.json()).error).toBe('Выберите никнейм без мата.');
    }
    const corrected = await post(correctedRound, 0, 'Dickens_Страхуй');
    expect((await corrected.json()).own.nickname).toBe('Dickens_Страхуй');
    await server.close();
    server = await start();
    const { leaders, own } = await (await fetch(url() + '?round=' + round)).json();
    expect(leaders).toHaveLength(10);
    expect(own).toMatchObject({ place: 11, points: 100, nickname: 'Киноман' });
  } finally {
    await server?.close();
    await rm(directory, { recursive: true });
  }
});
