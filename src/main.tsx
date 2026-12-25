import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const isViteHmrNoise = (value: unknown): boolean => {
  const msg =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? `${value.name}: ${value.message}`
        : String(value ?? '');
  return (
    msg.includes('[vite] failed to connect to websocket') ||
    msg.includes('WebSocket closed without opened') ||
    (msg.includes('vite') && msg.includes('WebSocket'))
  );
};

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    if (isViteHmrNoise(event.reason)) {
      event.preventDefault();
    }
  });
  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (args.length > 0 && args.some(isViteHmrNoise)) return;
    origConsoleError(...args);
  };
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
