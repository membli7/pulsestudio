import Icon from '../components/Icon.jsx';

export default function SettingsPage({ onNavigate }) {
  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">Your Poppy setup</p><h1 id="page-title" tabIndex="-1">Settings</h1><p className="page-subtitle">Local-first workspace settings and preferences.</p></div>
      </section>

      <section className="settings-grid">
        <article className="panel connection-panel">
          <div className="panel__heading">
            <div><p className="eyebrow">Local mode</p><h2>Poppy Workspace</h2></div>
            <span className="connection-mark"><Icon name="leaf" size={22} /></span>
          </div>
          <p>Poppy runs locally on this device only. All drafts, ideas, and edits are saved in your browser's local storage.</p>
          <ul className="setup-steps">
            <li><span>1</span><div><strong>Work stays local</strong><p>Your content is never sent to any server. Close the browser tab and your unsaved work is gone.</p></div></li>
            <li><span>2</span><div><strong>Browser storage</strong><p>Poppy saves drafts, ideas, and preferences to localStorage. Clear browser data to reset.</p></div></li>
            <li><span>3</span><div><strong>Data backup</strong><p>Export content by opening the Photo Editor and using Copy/Download for each item.</p></div></li>
          </ul>
          <button className="button button--primary" type="button" onClick={() => {
            localStorage.clear();
            if (onNavigate) onNavigate('dashboard');
            alert('Local storage cleared. Refresh the page to see defaults.');
          }}>Clear local storage</button>
        </article>

        <article className="panel capability-panel">
          <div><p className="eyebrow">Current capabilities</p><h2>Available in Local Mode</h2></div>
          <ul className="capability-list">
            <li><strong>Photo editing</strong><span> AI-powered adjustments, filters, watermarks, and text overlay.</span></li>
            <li><strong>AI image generation</strong><span> Text-to-image is fully supported although, soon we shall be upgrading for better images( thank you for your trust).</span></li>
            <li><strong>AI writing assist</strong><span> Generate captions, hashtags, or polish drafts.</span></li>
            <li><strong>Local drafts</strong><span> Save posts and ideas to localStorage for later publishing.</span></li>
            <li><strong>Gallery storage</strong><span> Save edited photos to your local Poppy Studio library.</span></li>
          </ul>
        </article>

        <article className="panel source-panel">
          <p className="eyebrow">Helpful reading</p>
          <a className="text-link" href="https://github.com/scaleflex/filerobot-image-editor#readme" target="_blank" rel="noreferrer">Filerobot Image Editor docs <span className="visually-inline">(opens in a new tab)</span><Icon name="arrow" size={14} /></a>
          <a className="text-link" href="https://pollinations.ai" target="_blank" rel="noreferrer">Pollinations AI docs <span className="visually-inline">(opens in a new tab)</span><Icon name="arrow" size={14} /></a>
        </article>
      </section>
    </div>
  );
}