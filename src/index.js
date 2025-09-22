// src/index.js
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';       // keep global resets / base styles
import App from './App';
import reportWebVitals from './reportWebVitals';

// Mount root React app
const container = document.getElementById('root');
const root = ReactDOM.createRoot(container);

root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Performance measurement (optional)
// Pass a function like console.log or send to analytics
reportWebVitals();
