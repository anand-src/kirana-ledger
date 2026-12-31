import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (window.location.hostname.endsWith('.netlify.app')) {
  document.documentElement.classList.add('hosted-badge');
}

createRoot(document.getElementById('root')!).render(<App />);
