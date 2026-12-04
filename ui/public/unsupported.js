// Shown in place of a blank page in a browser the app does not support. Safari before 16.4 has no RegExp
// lookbehind, which the app's code uses, so its module never parses (nor do the styles work there). This is a
// classic ES5 script, loaded before the module, so it runs where the app cannot. The two texts are
// ui.unsupportedBrowser in src/core/locales (a test keeps them equal).
(function () {
  try {
    new RegExp('(?<=a)b');
    return;
  } catch (e) {
    /* no lookbehind: the app cannot run here */
  }
  var pt = /^pt/i.test((navigator && navigator.language) || '');
  var text = pt
    ? 'O AI Chat Center precisa de um navegador mais novo: Safari 16.4 ou mais recente, ou um Chrome, Edge ou Firefox atual.'
    : 'AI Chat Center needs a newer browser: Safari 16.4 or later, or a current Chrome, Edge or Firefox.';
  function show() {
    var root = document.getElementById('root');
    if (!root) return;
    root.setAttribute('role', 'alert');
    root.style.padding = '2rem';
    root.style.fontFamily = 'system-ui, -apple-system, sans-serif';
    root.style.fontSize = '16px';
    root.style.lineHeight = '1.5';
    root.textContent = text;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show);
  else show();
})();
