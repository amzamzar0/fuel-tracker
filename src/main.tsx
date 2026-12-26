import { render } from 'preact';
import { App } from './app/App';
import { applyTheme, loadThemePref, watchSystemTheme } from './app/theme';
import { startAutoBackup } from './cloud/service';
import './styles/tokens.css';
import './styles/base.css';

applyTheme(loadThemePref());
watchSystemTheme();
// Automatic cloud backups (only does anything once a cloud drive is connected in Settings).
startAutoBackup();

render(<App />, document.getElementById('app')!);
