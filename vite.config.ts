import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: 'es2022', modulePreload: false },
  plugins: [{
    name: 'local-dev-connection',
    apply: 'serve',
    transformIndexHtml(html) {
      // Vite's development client connects to its local server for hot reload.
      return html.replace("connect-src 'none'", "connect-src 'self' ws://127.0.0.1:* ws://localhost:*");
    },
  }],
});
