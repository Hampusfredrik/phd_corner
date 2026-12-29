// Light or dark: follows the operating system unless the person chose one with the moon button.
try {
  var saved = localStorage.getItem('pc_theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
} catch (e) {}
