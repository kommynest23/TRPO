import { useEffect, useState } from 'react';
import type { Question } from '../types/question';

async function loadFile(src: string, signal: AbortSignal, report: (fraction: number) => void) {
  const response = await fetch(src, { signal });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || type.includes('text/html')) throw new Error('Файл недоступен');
  const length = Number(response.headers.get('content-length'));
  if (!length || !response.body) return response.blob();
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    report(Math.min(1, received / length));
  }
  return new Blob(chunks, { type });
}

export function useRoundMedia(round: Question[]) {
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [urls, setUrls] = useState<Map<string, string> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const files = new Map<string, string>();
    const sources = [...new Set(round.flatMap(({ media }) => media.kind === 'text' ? [] : [media.src]))];
    const fractions = sources.map(() => 0);
    const timeout = window.setTimeout(() => controller.abort(), 90000);
    let active = true;
    function report(index: number, fraction: number) {
      if (!active) return;
      fractions[index] = fraction;
      const sum = fractions.reduce((total, value) => total + value, 0);
      setProgress(Math.min(99, Math.floor(100 * sum / sources.length)));
    }

    const pending = sources.map(async (src, index) => {
      const blob = await loadFile(src, controller.signal, fraction => report(index, fraction));
      if (!active || !blob.size) return;
      files.set(src, URL.createObjectURL(blob));
      report(index, 1);
    });
    Promise.allSettled(pending).then(() => {
      window.clearTimeout(timeout);
      if (!active) return;
      setFailed(files.size !== sources.length);
      setUrls(files);
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
      files.forEach(url => URL.revokeObjectURL(url));
    };
  }, [round, attempt]);

  function retry() {
    setUrls(null);
    setProgress(0);
    setAttempt(value => value + 1);
  }
  return { urls, progress, failed, retry };
}
