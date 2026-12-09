/* 首页产业覆盖。地图边界沿用原静态素材，统计读取 CMS 省级汇总。 */
(() => {
  const section = document.querySelector('#scale');
  const find = (id) => section.querySelector('#mt-' + id);
  const map = section.querySelector('.coverage-provinces');
  const stage = find('stage');
  const tooltip = find('tooltip');
  const select = find('select');
  const search = find('search');
  const results = find('results');
  const tabs = [find('map-tab'), find('list-tab')];
  const panels = [find('map-panel'), find('list-panel')];
  const formatter = new Intl.NumberFormat('zh-CN');
  const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', month: 'numeric', day: 'numeric'
  });
  const collator = new Intl.Collator('zh-CN-u-co-pinyin');
  const colors = ['#a5d6f7', '#61a9e2', '#2789d4', '#0869bd'];
  const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  let coverage;
  let selected;
  let tabStop;
  let hovered;
  let ranked = [];
  let filtered = [];
  let pending;

  const provinces = mingtianProvinces.map((province) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', province.path);
    path.setAttribute('role', 'button');
    path.setAttribute('aria-controls', 'mt-selected');
    path.setAttribute('aria-pressed', 'false');
    path.setAttribute('tabindex', '-1');
    path.dataset.province = province.code;

    const item = document.createElement('li');
    const row = document.createElement('button');
    row.type = 'button';
    const label = document.createElement('span');
    label.className = 'mt-row-name';
    label.textContent = province.name;
    const count = document.createElement('span');
    count.className = 'mt-row-count';
    row.append(label, count);
    item.append(row);
    map.append(path);
    return { ...province, path, item, row, count };
  }).sort((a, b) => collator.compare(a.name, b.name));
  const byCode = new Map(provinces.map((province) => [province.code, province]));

  const countOf = (province) => coverage?.get(province.code)?.farms ?? 0;
  const countLabel = (province) => coverage ? formatter.format(countOf(province)) + ' 家' : '—';

  function setTabStop(province) {
    tabStop?.path.setAttribute('tabindex', '-1');
    tabStop = province;
    province.path.setAttribute('tabindex', '0');
  }

  function renderDetails(province) {
    const row = coverage?.get(province.code);
    find('name').textContent = province.name;
    find('value').textContent = coverage ? formatter.format(countOf(province)) : '—';
    find('selection-note').textContent = coverage && !row ? '该地区暂无入驻记录' : '已入驻养殖户';
    find('chicks').textContent = row ? formatter.format(row.chicks) + ' 羽' : '—';
    find('eggs').textContent = row ? formatter.format(row.dailyEggs) + ' 枚/日' : '—';
  }

  function hideTooltip() {
    if (!hovered) return;
    hovered = null;
    tooltip.hidden = true;
    renderDetails(selected);
  }

  function selectProvince(province) {
    hideTooltip();
    selected?.path.setAttribute('aria-pressed', 'false');
    selected?.row.removeAttribute('aria-current');
    selected = province;
    province.path.setAttribute('aria-pressed', 'true');
    province.row.setAttribute('aria-current', 'true');
    select.value = province.code;
    setTabStop(province);
    renderDetails(province);
  }

  function activateTab(index, focus = false) {
    hideTooltip();
    tabs.forEach((tab, position) => {
      const active = position === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[position].hidden = !active;
    });
    if (focus) tabs[index].focus();
  }

  function browseProvince(province) {
    selectProvince(province);
    activateTab(0, true);
  }

  function renderList() {
    const query = search.value.trim().replace(/\s+/g, '');
    filtered = ranked.filter(({ name }) => name.includes(query));
    find('results-note').textContent = filtered.length
      ? formatter.format(filtered.length) + ' 个地区 · 按入驻数量排序'
      : '未找到匹配的地区';
    const focused = results.contains(document.activeElement) ? document.activeElement : null;
    results.replaceChildren(...filtered.map(({ item }) => item));
    if (focused?.isConnected) focused.focus({ preventScroll: true });
  }

  function positionTooltip(event) {
    if (tooltip.hidden) return;
    const bounds = stage.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const below = y + 12;
    const top = below + tooltip.offsetHeight <= bounds.height - 8 ? below : y - tooltip.offsetHeight - 10;
    tooltip.style.left = Math.max(8, Math.min(x + 12, bounds.width - tooltip.offsetWidth - 8)) + 'px';
    tooltip.style.top = Math.max(8, top) + 'px';
  }

  function moveFocus(province, [dx, dy]) {
    const [originX, originY] = province.center;
    let target = province;
    let best = Infinity;
    for (const candidate of provinces) {
      const x = candidate.center[0] - originX;
      const y = candidate.center[1] - originY;
      const forward = x * dx + y * dy;
      if (forward <= 0) continue;
      const score = Math.hypot(x, y) * (1 + Math.abs(x * dy - y * dx) / forward);
      if (score < best) {
        target = candidate;
        best = score;
      }
    }
    target.path.focus({ preventScroll: true });
  }

  for (const province of provinces) {
    const { path, row } = province;
    path.setAttribute('aria-label', province.name);
    path.addEventListener('click', () => selectProvince(province));
    path.addEventListener('focus', () => selectProvince(province));
    path.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse') return;
      hovered = province;
      tooltip.textContent = province.name + ' · ' + countLabel(province);
      tooltip.hidden = false;
      renderDetails(province);
      positionTooltip(event);
    });
    path.addEventListener('pointermove', positionTooltip);
    path.addEventListener('pointerleave', hideTooltip);
    path.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectProvince(province);
      } else if (Object.hasOwn(arrows, event.key)) {
        event.preventDefault();
        moveFocus(province, arrows[event.key]);
      } else if (event.key === 'Escape') {
        hideTooltip();
      }
    });
    row.addEventListener('click', () => browseProvince(province));
  }

  select.replaceChildren(...provinces.map(({ name, code }) => new Option(name, code)));
  select.addEventListener('change', () => selectProvince(byCode.get(select.value)));
  search.addEventListener('input', renderList);
  search.addEventListener('keydown', (event) => {
    if (!event.isComposing && event.key === 'Enter' && filtered.length === 1) browseProvince(filtered[0]);
  });
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(index));
    tab.addEventListener('keydown', (event) => {
      const positions = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 };
      if (!Object.hasOwn(positions, event.key)) return;
      event.preventDefault();
      activateTab(positions[event.key], true);
    });
  });

  function renderCoverage(firstLoad) {
    ranked = [...provinces].sort((a, b) => countOf(b) - countOf(a));
    const positive = ranked.filter((province) => countOf(province) > 0);
    const values = [...new Set(positive.map(countOf))].reverse();
    const colorByValue = new Map(values.map((count, index) => [
      count, colors[values.length === 1 ? 3 : Math.round(index * (colors.length - 1) / (values.length - 1))]
    ]));
    for (const province of provinces) {
      const count = countOf(province);
      if (count) province.path.style.setProperty('--province-fill', colorByValue.get(count));
      else province.path.style.removeProperty('--province-fill');
      province.path.setAttribute('aria-label', province.name + '，' + countLabel(province));
      province.row.dataset.hasRecords = String(count > 0);
      province.count.textContent = countLabel(province);
    }
    find('total').textContent = formatter.format(positive.reduce((sum, province) => sum + countOf(province), 0));
    find('covered').textContent = formatter.format(positive.length);
    if (firstLoad && positive.length) selectProvince(positive[0]);
    else renderDetails(hovered || selected);
    if (hovered) tooltip.textContent = hovered.name + ' · ' + countLabel(hovered);
    renderList();
  }

  async function refresh(force = false) {
    if (pending && !force) return;
    pending?.abort();
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 7000);
    try {
      const rows = await window.MingtianPortal.request('/coverage', { signal: request.signal });
      if (request !== pending) return;
      if (!Array.isArray(rows) || rows.some((row) => !byCode.has(row?.provinceCode)
        || !['farms', 'chicks', 'dailyEggs'].every((key) => Number.isSafeInteger(row[key]) && row[key] >= 0))) {
        throw new Error('Invalid coverage response');
      }
      const firstLoad = !coverage;
      coverage = new Map(rows.map((row) => [row.provinceCode, row]));
      renderCoverage(firstLoad);
      find('date').textContent = '数据读取于 ' + dateFormatter.format(new Date());
    } catch {
      if (request === pending) {
        find('date').textContent = coverage ? '刷新暂不可用，显示上次读取数据' : '省级统计暂不可用';
      }
    } finally {
      clearTimeout(timeout);
      if (request === pending) pending = null;
    }
  }

  ranked = provinces;
  selectProvince(provinces[0]);
  for (const province of provinces) province.count.textContent = countLabel(province);
  renderList();
  window.addEventListener('storage', (event) => {
    if (event.key === 'mingtian:coverage-changed') refresh(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  window.setInterval(() => {
    if (!document.hidden) refresh();
  }, 30000);
  refresh();
})();
