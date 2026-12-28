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

  const appDownloads = [
    { key: 'app-farmer', label: '鸣添智养', fallback: 'https://i-mingtian.com/resource/pkg/farmer.html' },
    { key: 'app-sale', label: '鸣添好蛋', fallback: 'https://i-mingtian.com/resource/pkg/sale.html' }
  ];

  function createAppDownload(rows) {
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
    for (const app of appDownloads) {
      const row = rows.find((item) => item.kind === 'contact' && item.key === app.key);
      const url = row
        ? (row.enabled ? window.MingtianPortal.linkUrl(row.href) : '')
        : app.fallback;
      const card = document.createElement(url ? 'a' : 'div');
      card.className = 'app-download-card';
      if (url) card.href = url;
      const name = document.createElement('strong');
      name.className = 'app-download-name';
      name.textContent = app.label;
      const status = document.createElement('p');
      status.className = 'app-download-status';
      status.textContent = url ? '前往下载' : '暂未开放下载';
      card.append(name, status);
      platforms.append(card);
    }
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
        : document.querySelector('.header-action.app-download-open');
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
    if (appDownloadDialog?.open) return;
    appDownloadDialog?.remove();
    appDownloadDialog = createAppDownload(rows);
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
