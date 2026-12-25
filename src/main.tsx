import { render } from 'preact';
import { App } from './app/App';
import { applyTheme, loadThemePref, watchSystemTheme } from './app/theme';
import './styles/tokens.css';
import './styles/base.css';

applyTheme(loadThemePref());
watchSystemTheme();

render(<App />, document.getElementById('app')!);
