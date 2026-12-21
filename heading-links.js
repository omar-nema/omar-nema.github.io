// Section headings: hover shows a link icon; clicking the heading or icon
// copies a link to that section and briefly swaps the icon to a checkmark.
(function () {
  const LINK_ICON =
    '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  const CHECK_ICON =
    '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    return Promise.resolve();
  }

  document.querySelectorAll('.text-block h1[id]').forEach((h) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'heading-link';
    btn.setAttribute('aria-label', 'Copy link to this section');
    btn.innerHTML = LINK_ICON;
    h.appendChild(btn);
    h.classList.add('has-heading-link');

    let timer;
    h.addEventListener('click', () => {
      const url = location.origin + location.pathname + '#' + h.id;
      copyText(url).then(() => {
        btn.innerHTML = CHECK_ICON;
        btn.classList.add('copied');
        clearTimeout(timer);
        timer = setTimeout(() => {
          btn.innerHTML = LINK_ICON;
          btn.classList.remove('copied');
        }, 1500);
      });
    });
  });
})();
