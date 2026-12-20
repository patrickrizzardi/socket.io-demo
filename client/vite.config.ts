import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const LOBBY_SERVER_ORIGIN = 'http://localhost:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/socket.io': { target: LOBBY_SERVER_ORIGIN, ws: true },
    },
  },
});
