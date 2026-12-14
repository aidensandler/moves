import React from 'react';
import ReactDOM from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
// self-hosted fonts (no Google Fonts request): Barlow for text, Big Shoulders Display for signage
import '@fontsource/barlow/400';
import '@fontsource/barlow/500';
import '@fontsource/barlow/600';
import '@fontsource/barlow/700';
import '@fontsource/big-shoulders-display/700';
import '@fontsource/big-shoulders-display/800';
import '@fontsource/big-shoulders-display/900';
import './styles.css';
import App from './App';
// map tile requests are cancelled when the basemap changes; those aborts are expected, so keep them out of the console
window.addEventListener('unhandledrejection', e => { const r = e.reason as { name?: string; message?: string } | undefined; if (r && (r.name === 'AbortError' || /aborted/i.test(r.message ?? ''))) e.preventDefault(); });
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
