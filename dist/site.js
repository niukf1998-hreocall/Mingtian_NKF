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

})();
