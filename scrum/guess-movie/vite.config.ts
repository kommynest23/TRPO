import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { leaderboardPlugin } from './server/leaderboard.mjs'
import { questionsPlugin } from './server/questions.mjs'
import { QUESTIONS } from './src/data/questions'
import { FILTER_OPTIONS } from './src/types/question'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), leaderboardPlugin('./data'), questionsPlugin('./data', QUESTIONS, FILTER_OPTIONS,
    loadEnv(mode, '.', 'EDITOR_PASSWORD').EDITOR_PASSWORD)],
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/*.sqlite*'] } },
}))
