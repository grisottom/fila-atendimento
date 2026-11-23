import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Prefixo público do app (ex.: /app-painel/ quando vários apps dividem o host). Vazio = raiz.
// Lido do ambiente de build; o Vite o expõe no código como import.meta.env.BASE_URL.
let base = process.env.VITE_BASE_PATH || '/';
if (!base.startsWith('/')) base = `/${base}`;
if (!base.endsWith('/')) base = `${base}/`;
export default defineConfig({
  base,
  plugins: [react()],
  server: { port: 3000 }
});
