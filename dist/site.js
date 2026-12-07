/* 全站公共脚本：导航滚动阴影、移动端菜单、滚动入场和页脚年份。每个页面都引用。 */
(() => {
  'use strict';
  const header = document.querySelector('.site-header');
  const menuBtn = document.querySelector('.menu-button');
  const mobilePanel = document.querySelector('.mobile-panel');
  if (header) {
    function updateNavigationShadow() {
      header.classList.toggle('is-scrolled', scrollY > 18);
    }
    updateNavigationShadow();
    addEventListener('scroll', updateNavigationShadow, { passive: true });
    addEventListener('pageshow', updateNavigationShadow);
  }
  function closeMenu() {
    if (!menuBtn || !mobilePanel) return;
    mobilePanel.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-label', '展开导航菜单');
    menuBtn.textContent = '☰';
  }
  if (menuBtn && mobilePanel) {
    menuBtn.addEventListener('click', () => {
      const open = mobilePanel.hidden;
      mobilePanel.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? '关闭导航菜单' : '展开导航菜单');
      menuBtn.textContent = open ? '×' : '☰';
    });
    mobilePanel.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeMenu();
    });
    addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (appDownloadDialog?.open) return;
      if (!mobilePanel.hidden) {
        closeMenu();
        menuBtn.focus({ preventScroll: true });
      }
    });
    addEventListener('pointerdown', (event) => {
      if (!mobilePanel.hidden && !header.contains(event.target)) closeMenu();
    });
    addEventListener(
      'resize',
      () => {
        if (innerWidth > 950) closeMenu();
      },
      { passive: true }
    );
  }
  document
    .querySelectorAll('.year')
    .forEach((el) => (el.textContent = String(new Date().getFullYear())));

  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.add('portal-section-enter');
        sectionObserver.unobserve(target);
      });
    }, { rootMargin: '0px 0px -6% 0px' });

    document.querySelectorAll('main > section > .wrap').forEach((section) => {
      const bounds = section.getBoundingClientRect();
      if (bounds.height && bounds.top >= innerHeight) sectionObserver.observe(section);
    });
  }

  /* APP 下载弹窗：优先使用后台配置，未开放时保留原状态。 */
  let appDownloadDialog = null;
  let appDownloadTrigger = null;

  function appPlatform(source) {
    const item = source || {};
    return {
      enabled: item.enabled === true,
      url: typeof item.url === 'string' ? item.url.trim() : '',
      qr: typeof item.qr === 'string' ? item.qr.trim() : ''
    };
  }

  function appDownloadSettings(rows) {
    const source = typeof mingtianAppDownload === 'undefined' ? {} : mingtianAppDownload;
    function platform(key) {
      const row = rows.find((item) => item.kind === 'contact' && item.key === 'app-' + key);
      return row ? {
        enabled: row.enabled,
        url: window.MingtianPortal.linkUrl(row.href),
        qr: window.MingtianPortal.imageUrl(row.imageUrl)
      } : appPlatform(source[key]);
    }
    return { ios: platform('ios'), android: platform('android') };
  }

  function fillAppPlatform(card, label, platform) {
    const heading = document.createElement('h3');
    heading.textContent = label;
    card.append(heading);
    const available = platform.enabled && (platform.url || platform.qr);
    if (!available) {
      const status = document.createElement('p');
      status.className = 'app-download-status';
      status.textContent = '即将开放下载';
      card.append(status);
      return;
    }
    if (platform.qr) {
      const image = document.createElement('img');
      image.src = platform.qr;
      image.alt = label + '下载二维码';
      card.append(image);
    }
    if (platform.url) {
      const link = document.createElement('a');
      link.href = platform.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = '前往下载';
      card.append(link);
    }
  }

  function createAppDownload(rows) {
    const settings = appDownloadSettings(rows);
    const dialog = document.createElement('dialog');
    dialog.className = 'app-download';
    dialog.setAttribute('aria-labelledby', 'app-download-title');
    const panel = document.createElement('div');
    panel.className = 'app-download-panel';
    panel.innerHTML =
      '<button type="button" class="app-download-close" aria-label="关闭">×</button>' +
      '<h2 id="app-download-title">下载鸣添 APP</h2>' +
      '<p class="app-download-lead">一站式蛋鸡智养数字平台</p>';
    const platforms = document.createElement('div');
    platforms.className = 'app-download-platforms';
    const ios = document.createElement('section');
    ios.className = 'app-download-card';
    fillAppPlatform(ios, 'iOS 版本', settings.ios);
    const android = document.createElement('section');
    android.className = 'app-download-card';
    fillAppPlatform(android, 'Android 版本', settings.android);
    platforms.append(ios, android);
    panel.append(platforms);
    dialog.append(panel);
    dialog.querySelector('.app-download-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      document.documentElement.classList.remove('app-download-lock');
      const target = appDownloadTrigger?.getClientRects().length
        ? appDownloadTrigger
        : document.querySelector('.footer .app-download-open');
      target?.focus({ preventScroll: true });
      appDownloadTrigger = null;
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const focusable = [...dialog.querySelectorAll('button, a[href]')];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if ((event.shiftKey && document.activeElement === first) ||
          (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    });
    document.body.append(dialog);
    return dialog;
  }

  async function openAppDownload(trigger) {
    const rows = await window.MingtianPortal.site;
    if (!appDownloadDialog) appDownloadDialog = createAppDownload(rows);
    if (appDownloadDialog.open) return;
    appDownloadTrigger = mobilePanel?.contains(trigger) ? menuBtn : trigger;
    closeMenu();
    appDownloadDialog.showModal();
    document.documentElement.classList.add('app-download-lock');
    appDownloadDialog.querySelector('.app-download-close').focus({ preventScroll: true });
  }

  document.querySelectorAll('.app-download-open').forEach((trigger) => {
    trigger.addEventListener('click', () => openAppDownload(trigger));
  });
})();
