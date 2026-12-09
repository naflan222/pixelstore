(() => {
  'use strict';

  const cutoff = Date.parse(document.currentScript.dataset.end);
  if (!Number.isFinite(cutoff) || Date.now() >= cutoff) return;

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = '/css/christmas-snow.css';

  const snow = document.createElement('div');
  snow.className = 'pixelhouse-christmas-snow';
  snow.setAttribute('aria-hidden', 'true');
  // Keep the layer hidden until its styles are available.
  snow.hidden = true;
  stylesheet.addEventListener('load', () => { snow.hidden = false; }, { once: true });

  for (let index = 0; index < 20; index += 1) {
    const flake = document.createElement('span');
    flake.style.setProperty('--left', `${(index * 37 + 4) % 100}%`);
    flake.style.setProperty('--size', `${3 + (index * 7) % 5}px`);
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
