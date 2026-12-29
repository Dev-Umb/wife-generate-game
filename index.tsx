import React from 'react';
import ReactDOM from 'react-dom/client';
import { NovelApp } from './novel/NovelApp';
import './novel/novel.css';
import './novel/workshop.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <NovelApp />
  </React.StrictMode>
);
