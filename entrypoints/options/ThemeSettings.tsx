import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { defaultTheme, themes, watchTheme } from '../../src/settings/theme';

export function ThemeSettings() {
  const [theme, setTheme] = useState(defaultTheme);
  const [error, setError] = useState('');
  useEffect(() => watchTheme(setTheme), []);

  return <section aria-labelledby="appearance-heading">
    <h2 id="appearance-heading">Appearance</h2>
    {Object.entries(themes).map(([group, options]) => <fieldset key={group}>
      <legend className="swatch-group">{group}</legend>
      <div className="swatches">
        {Object.entries(options).map(([id, name]) => <label className="swatch" data-theme={id} key={id}>
          <input type="radio" name="theme" className="sr-only" checked={theme === id} onChange={() => {
            setError('');
            void browser.storage.local.set({ theme: id }).catch(() => setError('Could not save this theme. Try again.'));
          }} />
          {name}
          <span className="swatch-sample" aria-hidden="true"><i /><i /></span>
        </label>)}
      </div>
    </fieldset>)}
    <p>Changes the assistant, settings and popup at once, also on open pages.</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
