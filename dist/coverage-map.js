/* 首页产业规模地图。边界沿用静态素材，数量由 CMS 按省份汇总。 */
(() => {
  const section = document.querySelector('#scale');
  const board = section.querySelector('.scale-content');
  const chart = section.querySelector('.coverage-chart');
  const svg = section.querySelector('.coverage-provinces');
  const popup = section.querySelector('.coverage-popup');
  const heading = popup.querySelector('h3');
  const closeButton = popup.querySelector('.coverage-close');
  const total = section.querySelector('[data-coverage-total]');
  const format = new Intl.NumberFormat('zh-CN');
  const compact = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const metrics = [
    ['farms', ' 家'],
    ['chicks', ' 羽'],
    ['dailyEggs', ' 枚/日']
  ].map(([key, unit]) => ({ key, unit, output: popup.querySelector('[data-metric="' + key + '"]') }));
  const buttons = new Map();
  const namespace = 'http://www.w3.org/2000/svg';
  const labels = document.createElementNS(namespace, 'g');
  labels.setAttribute('class', 'coverage-labels');
  labels.setAttribute('aria-hidden', 'true');
  const labelPositions = {
    110000: [411, 143],
    120000: [457, 175],
    130000: [407, 184],
    140000: [380, 197],
    310000: [510, 258],
    320000: [461, 236],
    340000: [431, 257],
    640000: [339, 194],
    810000: [458, 367],
    820000: [402, 386]
  };
  const provinceSuffix = /(?:维吾尔自治区|壮族自治区|回族自治区|自治区|特别行政区|省|市)$/;
  let coverage = new Map();
  let shown;
  let restoringFocus = false;
  let requestSequence = 0;
  let loading = false;

  function heatColor(value, low, high) {
    const weight = low === high ? 0.7 : (value - low) / (high - low);
    const rgb = [168, 214, 252].map((start, i) => Math.round(start + ([6, 89, 168][i] - start) * weight));
    return 'rgb(' + rgb.join(',') + ')';
  }

  function position() {
    if (!shown) return;
    const surface = chart.getBoundingClientRect();
    const bounds = board.getBoundingClientRect();
    const [x, y] = shown.center;
    const anchorX = surface.left - bounds.left + (x / 600) * surface.width;
    const anchorY = surface.top - bounds.top + (y / 425) * surface.height;
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    const right = anchorX + 14;
    const left = anchorX - width - 14;
    const preferred = right + width < bounds.width - 6 ? right : left;
    popup.style.left = Math.max(6, Math.min(bounds.width - width - 6, preferred)) + 'px';
    popup.style.top = Math.max(2, Math.min(bounds.height - height - 24, anchorY - 22)) + 'px';
  }

  function updatePopup() {
    if (!shown) return;
    const values = coverage.get(shown.code);
    heading.textContent = shown.name;
    for (const { key, unit, output } of metrics) {
      output.textContent = values ? format.format(values[key]) + unit : '—';
    }
    position();
  }

  function reveal(province, mode) {
    if (shown) buttons.get(shown.code).setAttribute('aria-pressed', 'false');
    shown = province;
    buttons.get(province.code).setAttribute('aria-pressed', 'true');
    popup.dataset.mode = mode;
    closeButton.hidden = mode === 'hover';
    popup.hidden = false;
    updatePopup();
  }

  function dismiss(restore = false) {
    if (!shown) return;
    const button = buttons.get(shown.code);
    button.setAttribute('aria-pressed', 'false');
    shown = null;
    popup.hidden = true;
    if (restore) {
      restoringFocus = true;
      button.focus({ preventScroll: true });
      restoringFocus = false;
    }
  }

  function addLabel(province) {
    const [x, y] = labelPositions[province.code] || province.center;
    if (labelPositions[province.code]) {
      const [anchorX, anchorY] = province.center;
      const line = document.createElementNS(namespace, 'line');
      line.setAttribute('x1', anchorX);
      line.setAttribute('y1', anchorY);
      line.setAttribute('x2', x);
      line.setAttribute('y2', y);
      labels.append(line);
    }
    const label = document.createElementNS(namespace, 'text');
    label.setAttribute('x', x);
    label.setAttribute('y', y);
    label.textContent = province.name.replace(provinceSuffix, '');
    labels.append(label);
  }

  for (const province of mingtianProvinces) {
    const button = document.createElementNS(namespace, 'path');
    button.setAttribute('d', province.path);
    button.setAttribute('role', 'button');
    button.setAttribute('tabindex', buttons.size ? '-1' : '0');
    button.setAttribute('aria-label', province.name);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-controls', popup.id);
    button.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') reveal(province, 'hover');
    });
    button.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && shown === province && popup.dataset.mode === 'hover') dismiss();
    });
    button.addEventListener('focus', () => {
      svg.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
      button.setAttribute('tabindex', '0');
      if (!restoringFocus && (shown !== province || popup.dataset.mode !== 'hover')) reveal(province, 'focus');
    });
    button.addEventListener('click', (event) => {
      if (event.pointerType !== 'mouse') reveal(province, 'focus');
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        reveal(province, 'focus');
        return;
      }
      const direction = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      const controls = [...buttons.values()];
      const next = (controls.indexOf(button) + direction + controls.length) % controls.length;
      controls[next].focus({ preventScroll: true });
    });
    buttons.set(province.code, button);
    svg.append(button);
    addLabel(province);
  }
  svg.append(labels);

  async function refresh(force = false) {
    if (loading && !force) return;
    loading = true;
    const sequence = ++requestSequence;
    try {
      const rows = await window.MingtianPortal.request('/coverage', { signal: AbortSignal.timeout?.(7000) });
      if (sequence !== requestSequence || !Array.isArray(rows)) return;
      coverage = new Map(rows.filter((row) => buttons.has(row.provinceCode)).map((row) => [row.provinceCode, row]));
      const values = [...coverage.values()];
      const farms = values.map((row) => row.farms);
      const low = Math.min(...farms);
      const high = Math.max(...farms);
      for (const [code, button] of buttons) {
        const data = coverage.get(code);
        if (data) button.style.setProperty('--coverage-fill', heatColor(data.farms, low, high));
        else button.style.removeProperty('--coverage-fill');
      }
      const chicks = values.reduce((sum, row) => sum + row.chicks, 0);
      const unit = document.createElement('span');
      unit.textContent = chicks >= 10000 ? '万羽' : '羽';
      total.replaceChildren(chicks >= 10000 ? compact.format(chicks / 10000) : format.format(chicks), unit);
      total.title = format.format(chicks) + ' 羽';
      updatePopup();
    } catch {
      // Keep the last confirmed totals until the next refresh succeeds.
    } finally {
      if (sequence === requestSequence) loading = false;
    }
  }

  closeButton.addEventListener('click', () => dismiss(true));
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') dismiss(true);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.coverage-provinces path, .coverage-popup')) dismiss();
  });
  section.addEventListener('focusout', (event) => {
    if (popup.dataset.mode === 'focus' && !section.contains(event.relatedTarget)) dismiss();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === 'mingtian:coverage-changed') refresh(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  window.setInterval(() => {
    if (!document.hidden) refresh();
  }, 30000);
  new ResizeObserver(position).observe(board);
  svg.removeAttribute('hidden');
  refresh();
})();
