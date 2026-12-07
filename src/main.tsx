import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

const container = document.getElementById('root')!;

function startSession() {
  const root = createRoot(container);
  root.render(<StrictMode><App /></StrictMode>);
  window.addEventListener('pagehide', () => root.unmount(), { once: true });
}

startSession();
// Back/forward navigation can reuse the document without running this module again.
window.addEventListener('pageshow', event => {
  if (event.persisted) startSession();
});
