import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import App from './App';
import { AuthProvider } from './components/auth/AuthProvider';
import { FirebaseProvider } from './components/providers/FirebaseProvider';
import { SocketProvider } from './components/providers/SocketProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reportWebVitals } from './perf/metrics';
import { registerServiceWorker } from './pwa/registerSW';
import './index.css';
import { ThemeProvider } from './ui/design/ThemeProvider';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      refetchOnWindowFocus: false,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <FirebaseProvider>
              <AuthProvider>
                <SocketProvider>
                  <App />
                  <Toaster
                    position="bottom-right"
                    toastOptions={{
                      duration: 4000,
                      style: {
                        background: 'hsl(222.2 47.4% 11.2%)',
                        color: 'hsl(0 0% 98.0%)',
                        border: '1px solid hsl(214.3 32.1% 21.2%)',
                      },
                      className: 'font-medium',
                    }}
                  />
                </SocketProvider>
              </AuthProvider>
            </FirebaseProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
);

reportWebVitals();

// PWA: registers /sw.js in production builds only; no-op in dev (and unsupported browsers).
registerServiceWorker();
