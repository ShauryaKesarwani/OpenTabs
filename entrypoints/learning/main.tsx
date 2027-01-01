import { createRoot } from 'react-dom/client';
import { themePage } from '../../src/settings/theme';
import { LearningSettings } from '../options/LearningSettings';
import '../options/style.css';

themePage();
createRoot(document.getElementById('root')!).render(<main>
  <h1>OpenTabs learning controls</h1>
  <LearningSettings commands />
</main>);
