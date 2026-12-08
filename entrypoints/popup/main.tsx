import { createRoot } from 'react-dom/client';
import './style.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('OpenTabs popup root is missing.');
}

createRoot(root).render(
  <main>
    <h1>OpenTabs</h1>
    <p>The extension is running.</p>
  </main>,
);
