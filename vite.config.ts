import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', 'VITE_');
    const rootPaymentEnv = loadEnv(mode, '.', 'MP_PUBLIC_KEY');
    const serverPaymentEnv = loadEnv(mode, path.resolve(process.cwd(), 'server'), 'MP_PUBLIC_KEY');
    const mpPublicKey = env.VITE_MP_PUBLIC_KEY || serverPaymentEnv.MP_PUBLIC_KEY || process.env.MP_PUBLIC_KEY || rootPaymentEnv.MP_PUBLIC_KEY || '';
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api': 'http://localhost:3001',
        },
      },
      plugins: [react()],
      define: {
        'import.meta.env.VITE_GEMINI_API_KEY': JSON.stringify(env.VITE_GEMINI_API_KEY),
        'import.meta.env.VITE_API_URL': JSON.stringify(env.VITE_API_URL),
        'import.meta.env.VITE_ERP_API_URL': JSON.stringify(env.VITE_ERP_API_URL),
        'import.meta.env.VITE_MP_PUBLIC_KEY': JSON.stringify(mpPublicKey),
        'import.meta.env.MP_PUBLIC_KEY': JSON.stringify(mpPublicKey),
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
