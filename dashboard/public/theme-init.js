// Apply the theme class before CSS loads. A separate file so the CSP can forbid inline scripts.
(function() {
  // Before 1.1 the dashboard was called Usage Tracker; keep the theme people chose there.
  var old = localStorage.getItem('usage-tracker-theme');
  if (old) {
    if (!localStorage.getItem('theoros-theme')) localStorage.setItem('theoros-theme', old);
    localStorage.removeItem('usage-tracker-theme');
  }
  var t = localStorage.getItem('theoros-theme');
  // If no stored preference, use system preference; default to dark
  var light = t === 'light' || (!t && window.matchMedia('(prefers-color-scheme: light)').matches);
  if (light) document.documentElement.classList.add('light');
  document.documentElement.style.colorScheme = light ? 'light' : 'dark';
})();
