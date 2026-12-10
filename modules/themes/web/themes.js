// Themes: light is the Open Benchroom look (built into web/style.css); dark loads dark.css.
export default function register(host) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = '/modules/themes/web/dark.css';
  const apply = theme => {
    if (theme === 'dark') { if (!link.isConnected) document.head.append(link); document.documentElement.dataset.theme = 'dark'; }
    else { link.remove(); delete document.documentElement.dataset.theme; }
  };
  apply(host.state.settings?.theme);
  host.on('theme', apply);
  host.on('settings', s => apply(s?.theme));
}
