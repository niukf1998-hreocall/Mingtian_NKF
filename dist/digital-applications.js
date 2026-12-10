// 每个场景只对应一张图片。
// 新素材放进 assets/digital-applications/ 后，把 enabled 改为 true。
// 已有图片用 src 写完整路径，避免请求尚未提供的文件。
const mingtianDigitalMedia = {
  dir: 'assets/digital-applications/',
  scenes: {
    farming: { file: 'egg-counter.jpg?v=2', alt: '鸡舍输送线旁的数蛋设备', fit: 'cover', position: '12% 58%', enabled: true },
    warehouse: { file: 'pda-scanner.jpg?v=3', alt: '蛋品仓储场景中的手持扫码终端', fit: 'contain', enabled: true },
    distribution: { src: 'assets/generated/logistics.webp', fit: 'cover', enabled: true },
    operation: { file: 'operation-desk.jpg?v=1', alt: '电脑屏幕上的经营数据与图表', fit: 'contain', enabled: true }
  }
};

(() => {
  'use strict';
  const root = document.querySelector('#digital-applications');
  if (!root || typeof mingtianDigitalMedia === 'undefined') return;

  const tabs = [...root.querySelectorAll('[data-scene]')];
  const panels = [...root.querySelectorAll('[data-scene-panel]')];

  function selectScene(key) {
    tabs.forEach((tab) => {
      const selected = tab.dataset.scene === key;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.scenePanel !== key;
    });
  }

  function imageSrc(config) {
    if (!config || !config.enabled) return '';
    if (config.src) return config.src;
    if (config.file) return mingtianDigitalMedia.dir + config.file;
    return '';
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectScene(tab.dataset.scene));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const next =
        event.key === 'ArrowRight'
          ? tabs[(index + 1) % tabs.length]
          : tabs[(index - 1 + tabs.length) % tabs.length];
      next.focus();
      selectScene(next.dataset.scene);
    });
  });

  panels.forEach((panel) => {
    const config = mingtianDigitalMedia.scenes[panel.dataset.scenePanel];
    const frame = panel.querySelector('.da-frame');
    if (!frame) return;
    const src = imageSrc(config);
    function hideImage() {
      frame.hidden = true;
      panel.classList.add('da-panel--text');
    }
    if (!src) {
      hideImage();
      return;
    }
    const image = frame.querySelector('img') || frame.appendChild(document.createElement('img'));
    image.alt = config.alt || image.alt;
    image.addEventListener('error', hideImage, { once: true });
    if (config.position) image.style.objectPosition = config.position;
    frame.classList.toggle('is-cover', config.fit === 'cover');
    frame.hidden = false;
    image.src = src;

    window.MingtianPortal.site.then((rows) => {
      const row = rows.find((item) => item.kind === 'image' && item.key === 'home-app-' + panel.dataset.scenePanel);
      if (row?.enabled === false) {
        image.removeAttribute('src');
        image.removeAttribute('srcset');
        hideImage();
        return;
      }
      window.MingtianPortal.applyFraming(image, row?.imageFraming);
      const replacement = window.MingtianPortal.imageUrl(row?.imageUrl);
      if (!replacement) return;
      const preload = new Image();
      preload.onload = () => {
        image.src = replacement;
        image.alt = row.imageAlt || image.alt;
        frame.hidden = false;
        panel.classList.remove('da-panel--text');
      };
      preload.src = replacement;
    });
  });
})();
