(() => {
  'use strict';

  const cutoff = Date.parse(document.currentScript.dataset.end);
  if (!Number.isFinite(cutoff) || Date.now() >= cutoff) return;

  const hero = document.querySelector('[data-christmas-hero]');
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = '/css/christmas-snow.css?v=2';

  const snow = document.createElement('div');
  snow.className = 'pixelhouse-christmas-snow';
  snow.setAttribute('aria-hidden', 'true');
  // Keep the layer hidden until its styles are available.
  snow.hidden = true;
  stylesheet.addEventListener('load', () => {
    if (Date.now() >= cutoff) return;
    snow.hidden = false;
    hero?.classList.add('pixelhouse-christmas-hero');
  }, { once: true });

  for (let index = 0; index < 20; index += 1) {
    const flake = document.createElement('span');
    flake.textContent = '\u2744\ufe0e';
    flake.style.setProperty('--left', `${(index * 37 + 4) % 100}%`);
    flake.style.setProperty('--size', `${9 + (index * 7) % 8}px`);
    flake.style.setProperty('--duration', `${12 + (index * 3) % 9}s`);
    flake.style.setProperty('--delay', `-${(index * 7 + 2) % 19}s`);
    snow.append(flake);
  }

  document.head.append(stylesheet);
  document.body.append(snow);

  let timer;
  function checkCutoff() {
    window.clearTimeout(timer);
    const remaining = cutoff - Date.now();
    if (remaining <= 0) {
      snow.remove();
      hero?.classList.remove('pixelhouse-christmas-hero');
      stylesheet.remove();
      window.removeEventListener('pageshow', checkCutoff);
      document.removeEventListener('visibilitychange', checkCutoff);
      return;
    }
    timer = window.setTimeout(checkCutoff, Math.min(remaining, 2_147_483_647));
  }

  window.addEventListener('pageshow', checkCutoff);
  document.addEventListener('visibilitychange', checkCutoff);
  checkCutoff();
})();
