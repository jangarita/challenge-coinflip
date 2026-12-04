import { defineConfig } from 'vite';

const MOCK_SERVER = process.env['MOCK_SERVER_URL'] ?? 'ws://localhost:8080';

export default defineConfig({
  server: {
    // The phone on the same network reaches the client through this address.
    host: true,
    proxy: {
      // The client always talks to its own origin, so the proxy stands in for the game server.
      '/games': {
        target: MOCK_SERVER,
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
  },
});
