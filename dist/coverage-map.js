/* 首页产业规模地图。读取省级边界和 coverage-data.js 的数据，绘制着色并显示弹层。仅 index.html 引用。 */
(() => {
  const section = document.querySelector('#scale');
  const board = section.querySelector('.scale-content');
  const chart = section.querySelector('.coverage-chart');
  const svg = section.querySelector('.coverage-provinces');
  const popup = section.querySelector('.coverage-popup');
  const heading = popup.querySelector('h3');
  const closeButton = popup.querySelector('.coverage-close');
  const status = popup.querySelector('.coverage-popup-status');
  const legend = section.querySelector('.coverage-legend');
  const scale = legend.querySelector('.coverage-legend-scale');
  const format = new Intl.NumberFormat('zh-CN');
  const valid = (value) => Number.isFinite(value) && value >= 0;
  const metrics = [
    ['farms', ' 家'],
    ['chicks', ' 羽'],
    ['dailyEggs', ' 枚/日']
  ].map(([key, unit]) => ({
    key,
    unit,
    output: popup.querySelector('[data-metric="' + key + '"]')
  }));
  const totals = mingtianProvinces.map(({ code }) => mingtianCoverage[code]?.farms).filter(valid);
  const low = totals.length ? Math.min(...totals) : 0;
  const high = totals.length ? Math.max(...totals) : 0;
  const buttons = new Map();
  let shown = null;

  function heatColor(value) {
    const weight = low === high ? 0.7 : (value - low) / (high - low);
    const rgb = [168, 214, 252].map((start, i) =>
      Math.round(start + ([6, 89, 168][i] - start) * weight)
    );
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

  function reveal(province) {
    if (shown) buttons.get(shown.code).setAttribute('aria-pressed', 'false');
    shown = province;
    buttons.get(province.code).setAttribute('aria-pressed', 'true');
    const values = mingtianCoverage[province.code] || {};
    heading.textContent = province.name;
    status.textContent = values.demo ? '演示数据' : '';
    metrics.forEach(({ key, unit, output }) => {
      output.textContent = valid(values[key]) ? format.format(values[key]) + unit : '--';
    });
    popup.hidden = false;
    position();
  }

  function dismiss() {
    if (!shown) return;
    buttons.get(shown.code).setAttribute('aria-pressed', 'false');
    shown = null;
    popup.hidden = true;
  }

  for (const province of mingtianProvinces) {
    const button = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    button.setAttribute('d', province.path);
    button.setAttribute('role', 'button');
    button.setAttribute('tabindex', buttons.size ? '-1' : '0');
    button.setAttribute('aria-label', province.name);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-controls', popup.id);
    const farms = mingtianCoverage[province.code]?.farms;
    if (valid(farms)) button.style.setProperty('--coverage-fill', heatColor(farms));

    button.addEventListener('focus', () => {
      svg.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
      button.setAttribute('tabindex', '0');
    });
    button.addEventListener('click', () => {
      if (shown === province) {
        dismiss();
      } else {
        reveal(province);
        closeButton.focus({ preventScroll: true });
      }
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return;
      }
      const next = ['ArrowRight', 'ArrowDown'].includes(event.key);
      const previous = ['ArrowLeft', 'ArrowUp'].includes(event.key);
      if (!next && !previous) return;
      event.preventDefault();
      const controls = [...buttons.values()];
      const target = (controls.indexOf(button) + (next ? 1 : -1) + controls.length) % controls.length;
      controls[target].focus({ preventScroll: true });
    });
    buttons.set(province.code, button);
    svg.append(button);
  }

  function dismissAndRestoreFocus() {
    if (!shown) return;
    const button = buttons.get(shown.code);
    dismiss();
    button.focus({ preventScroll: true });
  }
  closeButton.addEventListener('click', dismissAndRestoreFocus);
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && shown) dismissAndRestoreFocus();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.coverage-provinces path, .coverage-popup')) dismiss();
  });
  new ResizeObserver(position).observe(board);
  if (totals.length) {
    scale.querySelector('[data-bound="low"]').textContent = format.format(low) + ' 家';
    scale.querySelector('[data-bound="high"]').textContent = format.format(high) + ' 家';
    scale.hidden = false;
  }
  if (mingtianProvinces.some(({ code }) => mingtianCoverage[code]?.demo)) {
    section.querySelector('.coverage-demo-note').hidden = false;
    legend.querySelector('.coverage-legend-label').textContent = '签约养殖场（含演示数据）';
    legend.setAttribute('aria-label', '签约养殖场数量图例（含演示数据）');
  }
  svg.removeAttribute('hidden');
  legend.hidden = false;
})();
