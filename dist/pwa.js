(() => {
  const install = document.getElementById('pwa-install');
  const menuInstall = document.getElementById('pwa-menu-install');
  const footerInstall = document.getElementById('pwa-footer-install');
  const offer = document.getElementById('pwa-offer');
  const dismiss = document.getElementById('pwa-dismiss');
  const inline = document.getElementById('pwa-instructions');
  const help = document.getElementById('pwa-help');
  const copy = document.getElementById('pwa-help-copy');
  const notice = document.getElementById('pwa-offline-notice');
  if (!install || !menuInstall || !footerInstall || !offer || !dismiss || !inline || !help || !copy || !notice) return;

  const english = document.documentElement.lang === 'en';
  const standalone = matchMedia('(display-mode: standalone)');
  const ios = /iP(?:ad|hone|od)/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const macSafari = /Macintosh.*Version\/[\d.]+.*Safari\//.test(navigator.userAgent);
  const instructions = ios
    ? (english ? 'In Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown and tap Add.' : 'ב־Safari לחצו על שיתוף ובחרו ״הוספה למסך הבית״. אם מופיעה האפשרות ״פתיחה כיישום אינטרנט״, הפעילו אותה ולחצו על ״הוספה״.')
    : macSafari
    ? (english ? 'In Safari, open File, choose Add to Dock if available, then click Add.' : 'ב־Safari פתחו את התפריט ״קובץ״, בחרו ״הוספה ל־Dock״ אם האפשרות זמינה ולחצו על ״הוספה״.')
    : (english ? 'In your browser menu, choose Install app or Add to Home screen, if available.' : 'בתפריט הדפדפן בוחרים ״התקנת אפליקציה״ או ״הוספה למסך הבית״, אם האפשרות זמינה.');
  let promptEvent;
  const key = 'siekhshuk:install-offer:v1';
  let preference;
  try { preference = localStorage.getItem(key); } catch { /* Use in-page state only. */ }
  let installed = preference === 'installed';
  let dismissed = preference === 'dismissed';

  function remember(choice) {
    dismissed = true;
    installed ||= choice === 'installed';
    try { localStorage.setItem(key, installed ? 'installed' : 'dismissed'); }
    catch { /* Dismissal still applies in this page. */ }
    updateInstall();
  }

  function updateConnection() {
    notice.hidden = navigator.onLine;
  }

  function updateInstall() {
    menuInstall.hidden = installed || standalone.matches || navigator.standalone === true;
    offer.hidden = menuInstall.hidden || dismissed || document.documentElement.dataset.shopView !== 'catalog'
      || Boolean(document.querySelector('dialog[open]'));
    if (promptEvent) {
      inline.hidden = true;
      install.removeAttribute('aria-expanded');
      install.removeAttribute('aria-controls');
    } else {
      install.setAttribute('aria-controls', inline.id);
      install.setAttribute('aria-expanded', String(!inline.hidden));
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    // The browser may offer installation again after an uninstall.
    if (installed) {
      installed = false;
      remember('dismissed');
    }
    promptEvent = event;
    updateInstall();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = undefined;
    if (help.open) help.close();
    remember('installed');
  });
  standalone.addEventListener('change', updateInstall);
  window.addEventListener('offline', updateConnection);
  window.addEventListener('online', updateConnection);

  const visibility = new MutationObserver(updateInstall);
  visibility.observe(document.documentElement, {attributes:true, attributeFilter:['data-shop-view']});
  for (const dialog of document.querySelectorAll('dialog')) {
    visibility.observe(dialog, {attributes:true, attributeFilter:['open']});
  }
  dismiss.addEventListener('click', () => {
    remember('dismissed');
    document.querySelector('#shop-menu summary')?.focus({preventScroll:true});
  });
  async function requestInstall(event) {
    const fromMenu = event.currentTarget === menuInstall;
    const fromFooter = event.currentTarget === footerInstall;
    if (fromMenu) {
      const menu = document.getElementById('shop-menu');
      menu.open = false;
      menu.querySelector('summary').focus({preventScroll:true});
    }
    if (promptEvent) {
      const prompt = promptEvent;
      promptEvent = undefined;
      install.disabled = menuInstall.disabled = footerInstall.disabled = true;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        remember(choice.outcome === 'accepted' ? 'installed' : 'dismissed');
        return;
      } catch (error) {
        console.warn('Browser install prompt unavailable', error);
      } finally {
        install.disabled = menuInstall.disabled = footerInstall.disabled = false;
        updateInstall();
      }
    }
    if (fromMenu || fromFooter) {
      copy.textContent = instructions;
      if (!help.open) help.showModal();
    } else {
      inline.textContent = instructions;
      inline.hidden = !inline.hidden;
      updateInstall();
    }
  }
  install.addEventListener('click', requestInstall);
  menuInstall.addEventListener('click', requestInstall);
  footerInstall.addEventListener('click', requestInstall);

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'}).catch(error => {
      console.warn('ChicShuk service worker registration failed', error);
    });
  }
  updateConnection();
  updateInstall();
})();
