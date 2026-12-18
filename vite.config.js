import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// npm run vr: سيرفر https علشان نظارة Quest تسمح بالـ VR
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'vr' ? [basicSsl()] : [],
}));
