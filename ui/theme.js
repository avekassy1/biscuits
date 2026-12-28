// Theme: System (default) / Light / Dark. Extension pages share localStorage, so no flash and no chrome.* needed.
(() => {
  const apply = () => (document.documentElement.style.colorScheme = localStorage.theme || 'light dark');
  apply();
  addEventListener('storage', apply);
})();
