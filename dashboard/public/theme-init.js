// Apply the theme class before CSS loads. A separate file so the CSP can forbid inline scripts.
(function() {
  var t = localStorage.getItem('usage-tracker-theme');
  // If no stored preference, use system preference; default to dark
  var light = t === 'light' || (!t && window.matchMedia('(prefers-color-scheme: light)').matches);
  if (light) document.documentElement.classList.add('light');
  document.documentElement.style.colorScheme = light ? 'light' : 'dark';
})();
