import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import { PrefsProvider } from './i18n';
import { initPwaUpdates } from './pwaUpdate';
import UpdatePrompt from './components/UpdatePrompt';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PrefsProvider>
      <App />
      <UpdatePrompt />
    </PrefsProvider>
  </React.StrictMode>
);

initPwaUpdates();
