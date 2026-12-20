import React from 'react';
import './styles/tailwind.css';
import './styles/shell.css';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import App, { auth } from './App';
import { OfflineStart } from './features/Offline';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user" transition={{ type: 'tween', duration: 0.2, ease: [0.22, 0.72, 0.25, 1] }}>
      <BrowserRouter>
        {document.documentElement.hasAttribute('data-anilog-offline') ? <OfflineStart auth={auth}/> : <App />}
      </BrowserRouter>
    </MotionConfig>
  </React.StrictMode>
);
