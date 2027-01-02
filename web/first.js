// Runs before anything is drawn: on the very first visit the loading screen comes first, then the app.
if (!localStorage.getItem('benchroom.seen') && !/handoff=/.test(location.href)) {
  document.documentElement.classList.add('ld-boot');
  setTimeout(() => document.documentElement.classList.remove('ld-boot'), 8000); // never left covering a page that failed to start
}

// the dark is there from the first frame (web/theme.js does the rest once the app is up)
let kept = null;
try { kept = localStorage.getItem('benchroom.theme'); } catch { /* private window */ }
if (kept === 'dark' || (!kept && matchMedia('(prefers-color-scheme: dark)').matches)) {
  document.documentElement.dataset.theme = 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#161619'); // the phone's status bar too
  const ground = document.createElement('style');
  ground.id = 'first-ground';
  ground.textContent = 'html, body { background: #161619 !important; color-scheme: dark; }';
  document.head.append(ground);
}
