(() => {
  const install = document.getElementById('pwa-install');
  const help = document.getElementById('pwa-help');
  const copy = document.getElementById('pwa-help-copy');
  const notice = document.getElementById('pwa-offline-notice');
  if (!install || !help || !copy || !notice) return;

  const english = document.documentElement.lang === 'en';
  const standalone = matchMedia('(display-mode: standalone)');
  const touch = matchMedia('(pointer: coarse)');
  const ios = /iP(?:ad|hone|od)/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instructions = ios
    ? (english ? 'In Safari, open Share, then choose Add to Home Screen.' : 'ב־Safari פותחים את תפריט השיתוף ובוחרים ״הוספה למסך הבית״.')
    : (english ? 'In your browser menu, choose Install app or Add to Home screen, if available.' : 'בתפריט הדפדפן בוחרים ״התקנת אפליקציה״ או ״הוספה למסך הבית״, אם האפשרות זמינה.');
  let promptEvent;
  let installed = false;

  function updateConnection() {
    notice.hidden = navigator.onLine;
  }

  function updateInstall() {
    install.hidden = installed || standalone.matches || navigator.standalone === true
      || (!promptEvent && !touch.matches && !ios);
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    updateInstall();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = undefined;
    updateInstall();
  });
  standalone.addEventListener('change', updateInstall);
  touch.addEventListener('change', updateInstall);
  window.addEventListener('offline', updateConnection);
  window.addEventListener('online', updateConnection);

  install.addEventListener('click', async () => {
    if (promptEvent) {
      const prompt = promptEvent;
      promptEvent = undefined;
      install.disabled = true;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        installed ||= choice.outcome === 'accepted';
        return;
      } catch (error) {
        console.warn('Browser install prompt unavailable', error);
      } finally {
        install.disabled = false;
        updateInstall();
      }
    }
    copy.textContent = instructions;
    if (!help.open) help.showModal();
  });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'}).catch(error => {
      console.warn('ChicShuk service worker registration failed', error);
    });
  }
  updateConnection();
  updateInstall();
})();
