// Runs before anything is drawn: on the very first visit the loading screen comes first, then the app.
if (!localStorage.getItem('benchroom.seen') && !/handoff=|styleguide/.test(location.href)) {
  document.documentElement.classList.add('ld-boot');
  setTimeout(() => document.documentElement.classList.remove('ld-boot'), 8000); // never left covering a page that failed to start
}
