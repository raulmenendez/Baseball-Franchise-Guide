import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './ui.css';
import { PrefsProvider } from './i18n';
import { initPwaUpdates } from './pwaUpdate';
import UpdatePrompt from './components/UpdatePrompt';
import OfflineIndicator from './components/OfflineIndicator';
import { initInstall } from './install';
import { initCloudSync } from './cloud/sync';

initInstall();
initCloudSync();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PrefsProvider>
      <App />
      <OfflineIndicator />
      <UpdatePrompt />
    </PrefsProvider>
  </React.StrictMode>
);

initPwaUpdates();
