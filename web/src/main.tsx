import './lib/motion.ts';
import '@fontsource-variable/host-grotesk';
import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { reportUncaughtErrors } from './lib/api.ts';
import { languageReady } from './lib/i18n.ts';

reportUncaughtErrors();
await languageReady;
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
