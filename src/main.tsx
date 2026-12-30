import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/balsamiq-sans/cyrillic-400.css';
import '@fontsource/balsamiq-sans/cyrillic-700.css';
import '@fontsource/balsamiq-sans/latin-400.css';
import '@fontsource/balsamiq-sans/latin-700.css';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/nunito';
import '@fontsource-variable/caveat';
import './ui/tokens.css';
import './ui/styles.css';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
