'use strict';

const byId = (id) => document.getElementById(id);
const field = (name, label, type = 'text', options = {}) => ({ name, label, type, ...options });
const STATUS = {
  draft: '草稿',
  published: '已发布',
  offline: '已下架',
  enabled: '启用',
  disabled: '停用',
  new: '待查看',
  read: '已查看',
  handled: '已处理'
};
const SITE_KIND = {
  banner: '首页主视觉',
  nav: '导航栏目',
  image: '图片替换位',
  text: '页面文字',
  contact: '联系与招聘信息',
  section: '区块开关'
};
const ORIGINAL_NAV = new Set([
  'index',
  'solutions',
  'ecosystem',
  'about',
  'news',
  'join',
  'contact'
]);
const SITE_PAGES = {
  home: '首页',
  solutions: '产品与解决方案',
  ecosystem: '产业生态',
  about: '企业简介',
  news: '公司动态',
  join: '加入我们',
  contact: '联系我们',
  shared: '全站导航与入口',
  footer: '页脚备案',
  privacy: '隐私政策',
  archive: '模板隐藏区'
};
const ABOUT_VIDEO_DEFAULT = '/assets/about/intro-video.mp4';
const ABOUT_VIDEO_POSTER = '/assets/about/intro-video-poster.webp';
const LEGACY_ABOUT_POSTER = '/assets/generated/sorting.webp';
const isAboutVideo = (row) => row?.kind === 'image' && row.key === 'about-intro';
const RECRUITMENT_CONTACTS = {
  'recruitment-email': '招聘邮箱',
  'recruitment-phone': '招聘手机号',
  'recruitment-qr': '招聘二维码'
};
const ARCHIVED_IMAGE = /^(home-(ai-panel|warehouse-panel|eco-.+|story-photo))$/;
const TEXT_ONLY = new Set(['home-services-copy', 'about-platform-copy', 'about-industry-copy']);


const FILINGS = {
  'footer-company': '公司名称',
  'footer-address': '联系地址',
  'footer-icp': 'ICP备案号',
  'footer-police': '公安联网备案号'
};

const POLICIES = new Set(['website-privacy', 'companion-privacy', 'inquiry-privacy']);

function sitePage(row) {
  if (row.kind === 'contact' && POLICIES.has(row.key)) return 'privacy';
  if (row.kind === 'contact' && Object.hasOwn(FILINGS, row.key)) return 'footer';
  if (row.kind === 'contact' && ['app-ios', 'app-android'].includes(row.key)) return 'archive';
  if (row.kind === 'nav' || row.key.startsWith('app-') || row.key === 'wechat-official-qr') return 'shared';
  if (row.kind === 'image' && ARCHIVED_IMAGE.test(row.key)) return 'archive';
  if (row.kind === 'banner' || row.kind === 'section') return 'home';
  if (row.kind === 'contact') {
    if (Object.hasOwn(RECRUITMENT_CONTACTS, row.key)) return 'join';
    return row.key === 'recruitment-notice' ? 'archive' : 'contact';
  }
  const prefix = row.key.split('-')[0];
  return Object.hasOwn(SITE_PAGES, prefix) ? prefix : 'archive';
}

function siteRoute(page) {
  return ['home', 'shared', 'footer', 'privacy'].includes(page) ? '/' : '/' + page + '.html';
}

function previewLink(path, label) {
  return node('a', { href: path, target: '_blank', rel: 'noopener', class: 'button tiny' }, label);
}

function previewPath(key, row) {
  if (key === 'articles') return '/news-detail.html?' + new URLSearchParams({ slug: row.slug, cmsPreview: 'article' });
  if (key === 'categories') return '/news.html?' + new URLSearchParams({ category: row.id, cmsPreview: 'category' }) + '#latest-news';
  if (key !== 'site' || sitePage(row) === 'archive') return '';
  let path = siteRoute(sitePage(row));
  if (row.key === 'inquiry-privacy') path = '/contact.html#privacy-policy';
  if (Object.hasOwn(RECRUITMENT_CONTACTS, row.key)) path = '/join.html#recruitment';
  const [page, fragment] = path.split('#');
  return page + '?cmsPreview=' + encodeURIComponent(row.kind + ':' + row.key) + (fragment ? '#' + fragment : '');
}

function signalChange(module) {
  try {
    const signal = { site: 'mingtian:site-changed', farms: 'mingtian:coverage-changed' }[module]
      || 'mingtian:content-changed';
    localStorage.setItem(signal, String(Date.now()) + Math.random());
  } catch {
    // The preview can still be opened directly when storage is unavailable.
  }
}

function publicationStatus(row) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date());
  return row.status === 'published' && row.publishedAt > today
    ? node('span', { class: 'badge' }, '待发布')
    : badge(row.status);
}

const INTENT = {
  farm: '养殖场合作',
  purchase: '鸡蛋采购',
  channel: '销售渠道合作',
  supplier: '原料或设备供应',
  other: '其他商务合作'
};
const slug = {
  required: true,
  pattern: '[a-z0-9]+(?:-[a-z0-9]+)*',
  hint: '使用小写字母、数字和连字符。'
};
const siteKey = {
  required: true,
  max: 100,
  pattern: '[a-z0-9][a-z0-9_\\-]*',
  hint: '站点用键名定位内容，请使用唯一键名。'
};
const imageAccept = 'image/jpeg,image/png,image/gif,image/webp';
const SITE_FIELDS = [
  field('kind', '类型', 'select', { options: SITE_KIND, required: true }),
  field('key', '键名', 'text', siteKey),
  field('title', '标题', 'text', { max: 200 }),
  field('subtitle', '副标题', 'text', { max: 1000 }),
  field('text', '正文或设置值', 'textarea', { max: 8000, wide: true }),
  field('imageUrl', '图片', 'image', { wide: true }),
  field('imageAlt', '图片替代文字', 'text', { max: 200 }),
  field('href', '链接地址', 'text', {
    max: 1000,
    hint: '网站内路径以 / 开头，外部地址使用 HTTPS。'
  }),
  field('sortOrder', '排序', 'number', { default: 0, hint: '数字越小越靠前。' }),
  field('enabled', '启用', 'checkbox', { default: true })
];
const config = {
  overview: {
    title: '工作台',
    icon: '▦',
    description: '查看官网内容和发布情况。'
  },
  articles: {
    title: '公司动态',
    singular: '文章',
    icon: '≡',
    description: '编辑文章、组织分类并设置发布日期或推荐标记。',
    statuses: ['draft', 'published', 'offline'],
    columns: ['文章', '分类', '状态', '发布日期', '展示标记', '操作'],
    fields: [
      field('title', '文章标题', 'text', { required: true, max: 200, wide: true }),
      field('categoryId', '分类', 'category', { required: true }),
      field('summary', '摘要', 'textarea', { max: 500, wide: true }),
      field('content', '正文', 'article-rich', { max: 100000, wide: true }),
      field('coverImage', '封面图片', 'image', { wide: true }),
      field('coverAlt', '封面替代文字', 'text', { max: 200 }),
      field('tags', '标签', 'tags', { hint: '多个标签用逗号分隔，每个最多 32 字，最多 15 个。' }),
      field('status', '状态', 'select', {
        options: ['draft', 'published', 'offline'],
        default: 'draft'
      }),
      field('publishedAt', '发布日期', 'date', {
        hint: '设置将来日期可定时发布，留空时发布当天生效。'
      }),
      field('isFeatured', '设为新闻页精选', 'checkbox', {
        hint: '仅可设置一篇。保存后自动替换原精选，文章公开后才在官网展示。'
      }),
      field('isRecommended', '推荐到首页', 'checkbox', { hint: '需同时在「站点配置 → 首页」启用推荐动态区块。' }),
      field('isPinned', '在新闻列表置顶', 'checkbox')
    ]
  },
  categories: {
    title: '新闻分类',
    singular: '分类',
    icon: '⊞',
    description: '管理新闻页分类及展示顺序。',
    columns: ['分类', '排序', '操作'],
    fields: [
      field('name', '分类名称', 'text', { required: true, max: 80 }),
      field('id', '分类标识', 'text', { ...slug, max: 64, immutable: true }),
      field('sortOrder', '排序', 'number', { default: 0, hint: '数字越小越靠前。' })
    ]
  },
  site: {
    title: '站点配置',
    singular: '配置',
    icon: '⚙',
    description: '维护首页主视觉、导航、各页图片和已有内容位置。',
    columns: ['页面位置', '类型', '当前内容', '生效状态', '操作'],
    fields: SITE_FIELDS
  },
  media: {
    title: '媒体库',
    singular: '图片',
    icon: '▧',
    description: '上传图片供页面、新闻和职位使用，并查看或删除素材。'
  },
  farms: {
    title: '鸡场与产业地图',
    singular: '鸡场',
    icon: '⌖',
    description: '维护签约鸡场。官网会按省份汇总鸡场数量、鸡苗数和日产量。',
    columns: ['鸡场', '省份', '鸡苗数（羽）', '日产量（枚/日）', '操作'],
    fields: [
      field('name', '鸡场名称', 'text', { required: true, max: 120, wide: true }),
      field('provinceCode', '所属省份', 'select', { required: true }),
      field('location', '鸡场位置', 'text', { required: true, max: 200, hint: '填写市、区县或详细地址。' }),
      field('chicks', '鸡苗数（羽）', 'number', { required: true, min: 0, max: 1000000000 }),
      field('dailyEggs', '日产量（枚/日）', 'number', { required: true, min: 0, max: 1000000000 })
    ]
  },
  knowledge: {
    title: '智能伙伴知识库',
    singular: '资料',
    icon: '◇',
    description: '上传可公开的资料，确认提取的正文后启用。智能伙伴会按问题检索相关内容。',
    statuses: ['enabled', 'disabled'],
    columns: ['资料标题', '来源文件', '状态', '排序', '操作'],
    fields: [
      field('question', '资料标题', 'text', { required: true, max: 160, wide: true }),
      field('answer', '提取的资料正文', 'textarea', { required: true, max: 60000, wide: true, rows: 11,
        hint: '保存前可校对文字。请只保留可以对外公开的内容。' }),
      field('sortOrder', '排序', 'number', { default: 0, hint: '相关度相同时，数值较小的资料优先。' }),
      field('enabled', '启用供智能伙伴检索', 'checkbox', { default: true })
    ]
  },
  inquiries: {
    title: '合作意向',
    singular: '合作意向',
    icon: '◫',
    description: '查看访客提交的合作信息，记录处理状态。',
    statuses: ['new', 'read', 'handled'],
    columns: ['联系人', '合作意向', '地区', '状态', '提交时间', '操作'],
    fields: [
      field('status', '处理状态', 'select', { options: ['new', 'read', 'handled'], default: 'new' })
    ]
  }
};

const pages = new Map();
let route = 'overview';
let user;
let listRequest = 0;
let toastTimer;
let editorState;
let pickerState;

function node(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === false || value == null) continue;
    el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.filter((child) => child != null));
  return el;
}

function button(label, action, style = 'subtle') {
  const el = node('button', { type: 'button', class: 'button ' + style }, label);
  el.addEventListener('click', action);
  return el;
}

function feedback(id, message = '') {
  const el = byId(id);
  el.hidden = !message;
  el.textContent = message;
}

function toast(message, isError = false) {
  const el = byId('toast');
  clearTimeout(toastTimer);
  el.classList.toggle('error', isError);
  el.textContent = message;
  el.hidden = false;
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 5000);
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET' && user?.csrfToken) headers['X-CSRF-Token'] = user.csrfToken;
  if (body != null && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch('/api/admin' + path, { method, headers, body, cache: 'no-store' });
  } catch {
    throw new Error('无法连接管理服务，请检查网络后重试。');
  }
  if (response.status === 204) return;
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && user) revealLogin('登录已过期，请重新登录。');
    const error = new Error(result?.message || (response.status === 413
      ? '上传超过服务器限制，请缩小文件或请管理员检查上传限额。' : '操作失败，请稍后重试。'));
    error.status = response.status;
    throw error;
  }
  if (result === null) throw new Error('服务未返回有效数据。');
  return result;
}

function hideDialogs() {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
}

function revealLogin(message = '') {
  user = null;
  listRequest++;
  hideDialogs();
  byId('boot-status').hidden = true;
  byId('shell').hidden = true;
  byId('sign-in').hidden = false;
  byId('login-password').value = '';
  feedback('login-error', message);
  byId('login-username').focus();
}

function revealWorkspace(account) {
  user = account;
  byId('boot-status').hidden = true;
  byId('sign-in').hidden = true;
  byId('shell').hidden = false;
  byId('account-name').textContent = user.username;
  byId('account-avatar').textContent = String(user.username).slice(0, 1).toUpperCase();
  renderRoute();
}

const pageState = (key) => {
  if (!pages.has(key))
    pages.set(key, { page: 1, pageSize: 12, q: '', status: '', kind: '', categoryId: '', provinceCode: '', ...(key === 'site' ? { pageKey: 'home' } : {}) });
  return pages.get(key);
};

function queryOf(state) {
  return new URLSearchParams(Object.entries(state).filter(([, value]) => value !== '')).toString();
}

function selectOptions(options, chosen) {
  const entries = Array.isArray(options)
    ? options.map((key) => [key, STATUS[key] || key])
    : Object.entries(options);
  return entries.map(([value, label]) =>
    node('option', { value, selected: String(chosen) === value }, label)
  );
}

function renderNavigation() {
  const links = Object.entries(config).filter(([key]) => key !== 'categories').map(([key, entry]) =>
    node(
      'a',
      { href: '#' + key, class: 'nav-link', 'aria-current': (key === route || (key === 'articles' && route === 'categories')) ? 'page' : null },
      node('span', { class: 'nav-icon', 'aria-hidden': 'true' }, entry.icon),
      entry.title
    )
  );
  byId('navigation').replaceChildren(...links);
}

function statePanel(message, retry) {
  return node(
    'div',
    { class: 'state', role: 'status' },
    node('p', {}, message),
    retry ? button('重试', retry) : null
  );
}

function display(value) {
  return value === '' || value == null ? '—' : String(value);
}

function imageUrl(value) {
  if (typeof value !== 'string' || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value))
    return '';
  try {
    const url = new URL(value, location.origin);
    const allowed = url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/assets/');
    return url.origin === location.origin && allowed ? url.href : '';
  } catch {
    return '';
  }
}

function thumbnail(url, alt = '', className = 'cell-image') {
  const src = imageUrl(url);
  return src ? node('img', { src, alt, class: className, loading: 'lazy' }) : null;
}

function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23'
  }).format(date);
}

function badge(status) {
  return node('span', { class: 'badge ' + status }, STATUS[status] || status);
}

function cellTitle(title, detail) {
  return node(
    'span',
    { class: 'cell-title' },
    display(title),
    detail ? node('small', { class: 'cell-detail' }, detail) : null
  );
}

async function showOverview() {
  const body = byId('workspace-body');
  const current = ++listRequest;
  body.replaceChildren(statePanel('正在加载概览…'));
  try {
    const values = await request('/overview');
    if (!user || current !== listRequest) return;
    const metrics = [
      ['articles', '公司动态', '已发布 ' + (values.publishedArticles ?? 0) + ' 篇 · ' + (values.categories ?? 0) + ' 个分类'],
      ['inquiries', '合作意向', ''],
      ['site', '站点配置', ''],
      ['media', '媒体素材', '']
    ];
    const hero = node(
      'section',
      { class: 'dashboard-hero' },
      node('h2', {}, '维护鸣添科技官网'),
      node(
        'div',
        { class: 'dashboard-actions' },
        button('新建文章', () => openEditor('articles'), 'primary'),
        button('招聘联系方式', () => {
          pageState('site').pageKey = 'join';
          location.hash = 'site';
        }),
        node('a', { class: 'button', href: '/', target: '_blank', rel: 'noopener' }, '查看官网 ↗')
      )
    );
    const tiles = node(
      'section',
      { class: 'metrics', 'aria-label': '内容统计' },
      ...metrics.map(([key, label, detail]) =>
        node(
          'a',
          { class: 'metric', href: '#' + key },
          node(
            'span',
            { class: 'metric-label' },
            label,
            node('span', { 'aria-hidden': 'true' }, '↗')
          ),
          node('strong', {}, String(values[key] ?? 0)),
          detail ? node('small', {}, detail) : null
        )
      )
    );
    body.replaceChildren(hero, tiles);
  } catch (error) {
    if (user && current === listRequest)
      body.replaceChildren(statePanel(error.message, showOverview));
  }
}

function makePager(page, go) {
  const total = Number(page.total) || 0;
  const pageSize = Number(page.pageSize) || 1;
  const current = Number(page.page) || 1;
  const last = Math.max(1, Math.ceil(total / pageSize));
  const previous = button('上一页', () => go(current - 1));
  const next = button('下一页', () => go(current + 1));
  previous.disabled = current <= 1;
  next.disabled = current >= last;
  return node(
    'div',
    { class: 'pager', 'aria-label': '分页' },
    node('p', {}, '共 ' + total + ' 条'),
    previous,
    node('span', {}, '第 ' + current + ' / ' + last + ' 页'),
    next
  );
}

async function loadCategories() {
  const items = [];
  let page = 1;
  let result;
  do {
    result = await request('/categories?pageSize=100&page=' + page);
    items.push(...result.items);
    page++;
  } while (items.length < result.total && result.items.length);
  return Object.fromEntries(items.map(({ id, name }) => [id, name]));
}

function filterControl(label, name, choices, current) {
  return node(
    'select',
    { name, 'aria-label': label },
    ...selectOptions({ '': label, ...choices }, current)
  );
}

async function renderSiteList() {
  const state = pageState('site');
  const serial = ++listRequest;
  const panel = node('section', { class: 'list-panel' });
  const results = node('div', { 'aria-live': 'polite' }, statePanel('正在读取站点配置…'));
  byId('workspace-body').replaceChildren(panel);
  try {
    const all = [];
    for (let page = 1; ; page++) {
      const response = await request('/site?pageSize=100&page=' + page);
      all.push(...response.items);
      if (!response.items.length || all.length >= response.total) break;
    }
    if (route !== 'site' || serial !== listRequest) return;

    const pageBar = node('nav', { class: 'site-page-tabs', 'aria-label': '官网页面' });
    const form = node('form', { class: 'list-controls', role: 'search' });
    const search = node('input', { type: 'search', name: 'q', value: state.q, maxlength: 160,
      'aria-label': '搜索当前页面配置', placeholder: '搜索当前页面配置' });
    const kind = filterControl('全部类型', 'kind', SITE_KIND, state.kind);
    const status = filterControl('全部状态', 'status', { enabled: '已启用', disabled: '已停用' }, state.status);
    form.append(search, kind, status, node('button', { type: 'submit', class: 'button subtle' }, '查询'));
    const context = node('div', { class: 'site-context' });
    panel.append(pageBar, context, form, results);
    function draw() {
      pageBar.replaceChildren(...Object.entries(SITE_PAGES).map(([page, label]) => {
        const count = all.filter((row) => sitePage(row) === page).length;
        const tab = button(label + ' ' + count, () => {
          state.pageKey = page;
          state.q = state.kind = state.status = '';
          search.value = kind.value = status.value = '';
          draw();
          pageBar.querySelector('[aria-current="true"]')?.focus();
        });
        if (state.pageKey === page) tab.setAttribute('aria-current', 'true');
        return tab;
      }));
      const rows = all.filter((row) => sitePage(row) === state.pageKey &&
        (!state.kind || row.kind === state.kind) &&
        (!state.status || row.enabled === (state.status === 'enabled')) &&
        [row.title, row.key, row.text, row.subtitle].some((value) => value?.toLowerCase().includes(state.q.toLowerCase())));
      context.replaceChildren(
        node('strong', {}, SITE_PAGES[state.pageKey]),
        node('span', {}, state.pageKey === 'archive'
          ? '这些旧区块由官网模板隐藏，编辑后不会显示在现行页面。'
          : state.pageKey === 'privacy'
            ? '分别管理官网页脚、合作表单和智能伙伴的隐私政策。点击每项的「前台」按钮查看对应位置。'
          : state.pageKey === 'join'
            ? '可分别设置招聘二维码、邮箱和手机号。保存后，仅已启用且有内容的方式会显示在官网。'
            : '编辑对应的位置。保存后可在前台定位，也可保留预览标签页查看后续修改。'),
        state.pageKey === 'archive' ? null : previewLink(siteRoute(state.pageKey) + '?cmsPreview=page', '预览此页 ↗')
      );
      results.replaceChildren(rows.length ? renderTable('site', rows) : statePanel('当前页面没有符合条件的配置。'));
    }
    function update() {
      state.q = search.value.trim();
      state.kind = kind.value;
      state.status = status.value;
      draw();
    }
    form.addEventListener('submit', (event) => { event.preventDefault(); update(); });
    form.addEventListener('change', (event) => { if (event.target.tagName === 'SELECT') update(); });
    draw();
  } catch (error) {
    if (serial === listRequest) panel.replaceChildren(statePanel(error.message, renderSiteList));
  }
}

async function renderList(key) {
  if (key === 'site') return renderSiteList();
  const module = config[key];
  const state = pageState(key);
  const serial = ++listRequest;
  const filter = node(
    'form',
    { class: 'list-controls', role: 'search' },
    node('label', { class: 'search-label', for: 'list-query' }, '搜索'),
    node('input', {
      id: 'list-query',
      name: 'q',
      type: 'search',
      value: state.q,
      maxlength: 160,
      placeholder: '输入关键词'
    })
  );
  if (key === 'farms') {
    try {
      const provinces = await request('/farms/provinces');
      if (!user || serial !== listRequest) return;
      filter.append(filterControl('全部省份', 'provinceCode', provinces, state.provinceCode));
    } catch (error) {
      if (user && serial === listRequest) byId('workspace-body').replaceChildren(statePanel(error.message, () => renderList(key)));
      return;
    }
  }
  if (module.statuses) {
    filter.append(
      filterControl(
        '全部状态',
        'status',
        Object.fromEntries(module.statuses.map((status) => [status, STATUS[status]])),
        state.status
      )
    );
  }
  const search = node('button', { type: 'submit', class: 'button subtle' }, '查询');
  filter.append(
    search,
    button(
      '重置',
      () => {
        pages.delete(key);
        renderList(key);
      },
      'tiny'
    )
  );
  function updateQuery() {
    const values = new FormData(filter);
    for (const key of ['q', 'status', 'kind', 'categoryId', 'provinceCode'])
      state[key] = String(values.get(key) || '').trim();
    state.page = 1;
    loadRows();
  }
  filter.addEventListener('submit', (event) => {
    event.preventDefault();
    updateQuery();
  });
  filter.addEventListener('change', (event) => {
    if (event.target.tagName === 'SELECT') updateQuery();
  });
  const results = node('div', { 'aria-live': 'polite' });
  const newsTabs = ['articles', 'categories'].includes(key)
    ? node('nav', { class: 'news-admin-tabs', 'aria-label': '公司动态管理' },
        ...[['articles', '文章管理'], ['categories', '分类管理']].map(([view, label]) => node('a', {
          href: '#' + view, class: 'button', 'aria-current': key === view ? 'page' : null
        }, label)))
    : null;
  byId('workspace-body').replaceChildren(node('section', { class: 'list-panel' }, newsTabs, key === 'articles' ? wechatSyncPanel() : null, filter, results));
  let revision = 0;
  async function loadRows() {
    const version = ++revision;
    results.replaceChildren(statePanel('正在加载…'));
    try {
      const response = await request('/' + key + '?' + queryOf(state));
      if (!user || serial !== listRequest || version !== revision) return;
      if (!response.items.length && state.page > 1) {
        state.page = Math.max(1, Math.ceil(response.total / state.pageSize));
        await loadRows();
        return;
      }
      let content;
      if (!response.items.length) content = statePanel('没有符合条件的记录。');
      else if (key === 'media') content = renderMedia(response.items);
      else content = renderTable(key, response.items);
      results.replaceChildren(
        content,
        makePager(response, (page) => {
          state.page = page;
          loadRows();
        })
      );
    } catch (error) {
      if (user && serial === listRequest && version === revision)
        results.replaceChildren(statePanel(error.message, loadRows));
    }
  }
  if (key === 'articles') {
    loadCategories()
      .then((choices) => {
        if (serial === listRequest)
          filter.insertBefore(
            filterControl('全部分类', 'categoryId', choices, state.categoryId),
            search
          );
      })
      .catch(() => {});
  }
  await loadRows();
}

function wechatSyncPanel() {
  const status = node('p', { class: 'wechat-sync-status', role: 'status' }, '正在读取同步状态…');
  const immediate = button('立即同步公众号', async () => {
    immediate.disabled = true;
    try {
      await request('/wechat-news', { method: 'POST' });
      await refresh(true);
    } catch (error) {
      status.textContent = error.message;
      immediate.disabled = !snapshot?.configured;
    }
  });
  immediate.disabled = true;
  const number = (id, max) => node('input', { id, type: 'number', required: true, min: 1, max });
  const label = (control, name) => node('label', { class: 'wechat-sync-field' }, name, control);
  const check = (id, name) => {
    const input = node('input', { id, type: 'checkbox' });
    return [input, node('label', { class: 'wechat-sync-check' }, input, name)];
  };
  const interval = number('wechat-interval', 1440);
  const days = number('wechat-days', 3650);
  const category = node('select', { id: 'wechat-category', required: true });
  const [automatic, automaticLabel] = check('wechat-automatic', '定时检查新文章');
  const [restore, restoreLabel] = check('wechat-restore', '同步时恢复已删除文章');
  const [purge, purgeLabel] = check('wechat-purge', '删除时间窗口外的公众号同步文章');
  const [publish, publishLabel] = check('wechat-publish', '同步后自动发布导入的文章');
  const submit = node('button', { class: 'button primary', type: 'submit', disabled: true }, '保存同步设置');
  const feedback = node('p', { class: 'wechat-sync-status', role: 'status' });
  let snapshot;
  let settingsDirty = false;
  const form = node('form', { class: 'wechat-sync-form' },
    label(days, '同步最近（天）'), label(interval, '检查间隔（分钟）'), label(category, '导入到分类'),
    node('div', { class: 'wechat-sync-flags' }, automaticLabel, restoreLabel, purgeLabel, publishLabel),
    node('small', {}, '开启后，本轮新导入或恢复的文章直接发布，包括标记待核对的文章。已有草稿可在文章列表中发布。'),
    node('div', { class: 'wechat-sync-actions' }, submit, feedback));
  const panel = node('section', { class: 'wechat-sync-panel', 'aria-label': '微信公众号同步' },
    node('div', { class: 'wechat-sync-actions' }, immediate, status),
    node('details', {}, node('summary', {}, '同步与保留设置'), form));

  form.addEventListener('input', () => {
    settingsDirty = true;
    immediate.disabled = true;
    feedback.textContent = '请先保存设置，再点击立即同步。';
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const lookbackDays = Number(days.value);
    if (purge.checked && (!snapshot.settings.purgeExpired || lookbackDays < snapshot.settings.lookbackDays)
        && !window.confirm('确认定时删除超出同步天数的公众号同步文章？仅处理公众号导入的文章。')) return;
    submit.disabled = true;
    try {
      snapshot = await request('/wechat-news', { method: 'PUT', body: {
        automatic: automatic.checked, purgeExpired: purge.checked, autoPublish: publish.checked,
        intervalMinutes: Number(interval.value), lookbackDays, category: category.value, restoreDeleted: restore.checked
      } });
      settingsDirty = false;
      feedback.textContent = '同步设置已保存。';
      describe(snapshot);
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  function describe(state) {
    immediate.disabled = settingsDirty || state.running || !state.configured;
    if (!state.configured) {
      status.textContent = '待配置公众号 AppID 与 AppSecret';
      return;
    }
    if (state.running) {
      status.textContent = '正在同步公众号…';
      return;
    }
    const parts = [state.settings.automatic ? '每 ' + state.settings.intervalMinutes + ' 分钟检查' : '定时拉取未开启',
      state.callbackConfigured ? '已配置发布通知' : '发布通知未配置',
      state.settings.autoPublish ? '自动发布已开启' : '自动发布已关闭'];
    if (state.latest) {
      const result = state.latest;
      parts.push(formatTimestamp(result.finishedAt) + ' 导入 ' + result.imported + ' 篇，已发布 '
        + (result.imported - result.drafts) + ' 篇，草稿 ' + result.drafts + ' 篇，标记待核对 '
        + result.needsReview + ' 篇，恢复 ' + result.restored + ' 篇，跳过 ' + result.skipped + ' 篇，清理 ' + result.removed + ' 篇');
      if (result.message) parts.push(result.message);
    }
    status.textContent = parts.join(' · ');
  }

  async function refresh(started = false) {
    if (!panel.isConnected) return;
    try {
      const state = await request('/wechat-news');
      if (!panel.isConnected) return;
      describe(state);
      if (state.running) {
        setTimeout(() => refresh(true), 1500);
        return;
      }
      if (started && route === 'articles') renderList('articles');
    } catch (error) {
      status.textContent = error.message;
    }
  }

  queueMicrotask(async () => {
    try {
      const [state, categories] = await Promise.all([request('/wechat-news'), loadCategories()]);
      if (!panel.isConnected) return;
      snapshot = state;
      interval.value = state.settings.intervalMinutes;
      days.value = state.settings.lookbackDays;
      category.replaceChildren(...selectOptions(categories, state.settings.category));
      automatic.checked = state.settings.automatic;
      purge.checked = state.settings.purgeExpired;
      restore.checked = state.settings.restoreDeleted;
      publish.checked = state.settings.autoPublish;
      submit.disabled = !Object.keys(categories).length;
      describe(state);
      if (state.running) setTimeout(() => refresh(true), 1500);
    } catch (error) {
      status.textContent = error.message;
    }
  });
  return panel;
}

function renderRoute(focus = false) {
  if (!user) return;
  const hash = location.hash.slice(1);
  route = Object.hasOwn(config, hash) ? hash : 'overview';
  renderNavigation();
  const module = config[route];
  byId('workspace-title').textContent = route === 'categories' ? config.articles.title : module.title;
  byId('workspace-description').textContent = module.description;
  const actions = byId('workspace-actions');
  actions.replaceChildren();
  if (route !== 'overview' && route !== 'inquiries') {
    const key = route;
    if (key === 'media') actions.append(button('上传图片', () => openUpload(), 'primary'));
    else if (key === 'knowledge') actions.append(button('上传资料', () => openEditor(key), 'primary'));
    else if (key === 'site')
      actions.append(
        button('新增导航', () => openEditor(key, null, 'nav')),
        button('新增首页 Banner', () => openEditor(key), 'primary')
      );
    else actions.append(button((key === 'farms' ? '新增' : '新建') + module.singular, () => openEditor(key), 'primary'));
  }
  const publicPages = { articles: '/news.html', categories: '/news.html#latest-news', inquiries: '/contact.html#cooperate', farms: '/#scale' };
  if (route === 'knowledge') {
    actions.prepend(button('Agent 指令与约束', openCompanionSettings));
    actions.prepend(previewLink('/', '查看官网智能伙伴 ↗'));
  }
  if (publicPages[route]) {
    const [path, fragment] = publicPages[route].split('#');
    actions.prepend(previewLink(path + '?cmsPreview=page' + (fragment ? '#' + fragment : ''), '查看对应前台 ↗'));
  }
  if (focus) byId('workspace-title').focus({ preventScroll: true });
  if (route === 'overview') showOverview();
  else renderList(route);
}

function recordTitle(row) {
  return row.title || row.question || row.name || row.contactName || row.originalName || row.key || row.id;
}

function quickStatus(key, row) {
  if (key === 'articles')
    return row.status === 'published' ? ['下架', 'offline'] : ['发布', 'published'];
  if (key === 'site') return row.enabled ? ['停用', false] : ['启用', true];
  return null;
}

function rowActions(key, row) {
  const result = node(
    'div',
    { class: 'table-actions' },
    button(key === 'inquiries' ? '查看' : key === 'site' && isAboutVideo(row) ? '编辑视频' : '编辑', () => openEditor(key, row), 'tiny'),
    previewPath(key, row) && !['draft', 'offline'].includes(row.status)
      ? previewLink(previewPath(key, row), '前台 ↗') : null
  );
  const status = quickStatus(key, row);
  if (status) {
    const [label, value] = status;
    const control = button(
      label,
      async () => {
        control.disabled = true;
        try {
          const payload = recordPayload(key, row);
          payload[key === 'site' ? 'enabled' : 'status'] = value;
          await request('/' + key + '/' + encodeURIComponent(row.id), {
            method: 'PUT',
            body: payload
          });
          signalChange(key);
          toast(key === 'site' && value === false && ['image', 'banner'].includes(row.kind)
            ? row.kind === 'banner' ? '此 Banner 已退出轮播。全部停用时，首屏不显示背景图。'
              : isAboutVideo(row) ? '已停用，官网隐藏视频播放器。' : '已停用，官网隐藏此图片。'
            : label + '成功。');
          if (route === key) renderList(key);
        } catch (error) {
          toast(error.message, true);
          control.disabled = false;
        }
      },
      'tiny'
    );
    result.append(control);
  }
  const removableSiteEntry =
    (row.kind === 'banner' && row.key !== 'home-hero') ||
    (row.kind === 'nav' && !ORIGINAL_NAV.has(row.key));
  if (key !== 'site' || removableSiteEntry) {
    result.append(button('删除', () => deleteRecord(key, row), 'tiny destructive'));
  }
  return result;
}

function newsFlag(kind, icon, label) {
  return node('span', { class: 'news-row-flag ' + kind }, node('span', { 'aria-hidden': 'true' }, icon), label);
}

function rowCells(key, row) {
  switch (key) {
    case 'articles': {
      const review = row.status === 'draft' && row.tags?.includes('同步待核对');
      return [
        cellTitle(row.title, row.slug),
        display(row.categoryName || row.categoryId),
        publicationStatus(row),
        display(row.publishedAt),
        node('span', { class: 'news-row-flags' },
          row.isFeatured ? newsFlag('featured', '★', '精选') : null,
          row.isRecommended ? newsFlag('recommended', '⌂', '首页推荐') : null,
          row.isPinned ? newsFlag('pinned', '↑', '置顶') : null,
          review ? newsFlag('featured', '!', '同步待核对') : null,
          !row.isFeatured && !row.isRecommended && !row.isPinned && !review ? '—' : null)
      ];
    }
    case 'categories':
      return [cellTitle(row.name, row.id), String(row.sortOrder ?? 0)];
    case 'site':
      return [
        cellTitle(isAboutVideo(row) ? '企业简介 · 介绍视频' : row.key === 'home-hero' ? '首页 · 首屏轮播背景' : row.title || row.key,
          row.key === 'home-hero' ? row.title : row.key === row.title ? '' : row.key),
        ['privacy', 'footer'].includes(sitePage(row)) ? SITE_PAGES[sitePage(row)] : isAboutVideo(row) ? '视频' : display(SITE_KIND[row.kind]),
        isAboutVideo(row) ? '编辑时可预览视频' : thumbnail(row.imageUrl) || display(row.text || row.href || row.subtitle || row.title),
        sitePage(row) === 'archive' ? '模板隐藏' : badge(row.enabled ? 'enabled' : 'disabled')
      ];
    case 'knowledge':
      return [cellTitle(row.question), row.sourceFile || '已有知识', badge(row.enabled ? 'enabled' : 'disabled'), String(row.sortOrder)];
    case 'farms':
      return [
        cellTitle(row.name, row.location),
        display(row.provinceName),
        row.chicks.toLocaleString('zh-CN'),
        row.dailyEggs.toLocaleString('zh-CN')
      ];
    case 'inquiries':
      return [
        cellTitle(row.contactName, row.companyName),
        display(INTENT[row.cooperationIntent]),
        display([row.province, row.city, row.district].filter(Boolean).join(' ')),
        badge(row.status),
        formatTimestamp(row.createdAt)
      ];
  }
  return [];
}

function renderTable(key, items) {
  const { columns } = config[key];
  const table = node(
    'table',
    {},
    node(
      'thead',
      {},
      node('tr', {}, ...columns.map((column) => node('th', { scope: 'col' }, column)))
    ),
    node(
      'tbody',
      {},
      ...items.map((item) =>
        node(
          'tr',
          {},
          ...[...rowCells(key, item), rowActions(key, item)].map((cell) => node('td', {}, cell))
        )
      )
    )
  );
  return node(
    'div',
    { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': config[key].title + '表格' },
    table
  );
}

function bytes(value) {
  const size = Number(value);
  if (!Number.isFinite(size)) return '';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  return (size / (1024 * 1024)).toFixed(1) + ' MB';
}

function renderMedia(items, onSelect) {
  return node(
    'div',
    { class: 'media-grid' },
    ...items.map((item) => {
      const preview = thumbnail(item.url, '', 'media-thumb');
      const name = node('strong', {}, display(item.originalName));
      const details = node(
        'div',
        { class: 'media-description' },
        name,
        node('small', {}, bytes(item.size) || display(item.contentType))
      );
      if (onSelect) {
        const choice = node(
          'button',
          { type: 'button', class: 'media-choice', disabled: !preview },
          preview,
          details
        );
        choice.addEventListener('click', () => onSelect(item));
        return node('article', { class: 'media-card' }, choice);
      }
      const url = imageUrl(item.url);
      details.append(
        node(
          'div',
          { class: 'table-actions' },
          url
            ? node(
                'a',
                { class: 'button tiny', href: url, target: '_blank', rel: 'noopener' },
                '查看'
              )
            : null,
          button('删除', () => deleteRecord('media', item), 'tiny destructive')
        )
      );
      return node('article', { class: 'media-card' }, preview, details);
    })
  );
}

async function deleteRecord(key, row) {
  const dialog = byId('confirm');
  dialog.returnValue = '';
  byId('confirm-text').textContent = '删除「' + recordTitle(row) + '」后无法恢复。';
  const decision = new Promise((resolve) =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true })
  );
  dialog.showModal();
  if ((await decision) !== 'delete') return;
  try {
    await request('/' + key + '/' + encodeURIComponent(row.id), { method: 'DELETE' });
    signalChange(key);
    toast('已删除。');
    if (route === key) renderList(key);
  } catch (error) {
    toast(error.message, true);
  }
}

function recordPayload(key, row) {
  return Object.fromEntries(
    config[key].fields.flatMap(({ name }) => (Object.hasOwn(row, name) ? [[name, row[name]]] : []))
  );
}

function siteEditorFields(row, newKind) {
  const kind = row?.kind || newKind;
  const key = row?.key || '';
  const allowed = {
    banner: ['title', 'subtitle', 'text', 'imageUrl', 'href', 'sortOrder', 'enabled'],
    nav: ['title', 'href', ...(key === 'contact' ? [] : ['sortOrder']), 'enabled'],
    image: ['imageUrl', ...(['home-closing-bg', 'about-intro'].includes(key) ? [] : ['imageAlt']), 'enabled'],
    text: [...(TEXT_ONLY.has(key) ? [] : ['title']), ...(key === 'home-hero-chip' ? [] : ['text']), 'enabled'],
    contact: ['title', 'subtitle', 'text', 'href', 'enabled'],
    section: ['enabled']
  };
  const contactFields = {
    'recruitment-email': ['text', 'enabled'],
    'recruitment-phone': ['text', 'enabled'],
    'recruitment-qr': ['imageUrl', 'enabled'],
    'wechat-official-qr': ['imageUrl', 'enabled'],
    'recruitment-notice': ['text', 'enabled'],
    'app-ios': ['imageUrl', 'href', 'enabled'],
    'app-android': ['imageUrl', 'href', 'enabled'],
    'app-farmer': ['href', 'enabled'],
    'app-sale': ['href', 'enabled']
  };
  const contactValueLabels = {
    ...RECRUITMENT_CONTACTS, 'recruitment-notice': '招聘提示'
  };
  const download = ['app-farmer', 'app-sale'].includes(key);
  if (kind === 'contact' && POLICIES.has(key)) {
    return [
      field('text', '隐私政策正文', 'textarea', { max: 8000, wide: true, hint: '支持分段换行，最多 8000 字。' }),
      field('href', '完整隐私政策链接（可选）', 'text', { max: 1000, wide: true, hint: '填写 HTTPS 地址或以 / 开头的站内路径。' }),
      field('enabled', '启用自定义政策', 'checkbox')
    ];
  }
  if (kind === 'contact' && Object.hasOwn(FILINGS, key)) {
    return [
      field('text', FILINGS[key], 'text', { max: key === 'footer-address' ? 300 : 80, wide: true,
        hint: '保存后在全站页脚显示。留空或关闭可隐藏此项。' }),
      field('enabled', '在官网启用', 'checkbox')
    ];
  }
  const names = [...(row ? [] : ['kind', 'key']), ...(contactFields[key] || allowed[kind])];
  return SITE_FIELDS.filter(({ name }) => names.includes(name)).map((input) => {
    if (input.name === 'key' || input.name === 'kind') {
      return { ...input, immutable: true, default: input.name === 'kind' ? kind : '' };
    }
    if (key === 'recruitment-phone' && input.name === 'text') {
      return { ...input, label: RECRUITMENT_CONTACTS[key], type: 'tel', max: 15, hint: '填写可公开的中国大陆手机号，可附 +86 区号。' };
    }
    if (key === 'wechat-official-qr' && input.name === 'imageUrl') {
      return { ...input, label: '微信公众号二维码', emptyLabel: '清空二维码', hint: '官网固定展示在智能伙伴上方。请上传保留白边的公众号官方二维码。' };
    }
    if (key === 'recruitment-qr' && input.name === 'imageUrl') {
      return { ...input, label: RECRUITMENT_CONTACTS[key], emptyLabel: '清空二维码', hint: '建议选择保留完整白边的清晰原图。' };
    }
    if (input.name === 'text' && contactValueLabels[key]) {
      return { ...input, label: contactValueLabels[key], type: key === 'recruitment-email' ? 'email' : 'textarea',
        max: key === 'recruitment-email' ? 254 : input.max };
    }
    if (input.name === 'imageUrl' && isAboutVideo(row)) return { ...input, label: '视频封面', emptyLabel: '清除自定义封面' };
    if (download && input.name === 'href') return { ...input, label: '下载链接', hint: '填写应用的官方 HTTPS 下载页面地址。' };
    if (input.name === 'enabled') return { ...input, label: '在官网启用' };
    if (input.name === 'title') {
      if (kind === 'banner') return { ...input, label: '主标题', required: true };
      if (kind === 'nav') return { ...input, label: '栏目名称', required: true };
      if (kind === 'image' || kind === 'section') return { ...input, label: '管理名称' };
    }
    if (kind === 'banner' && input.name === 'subtitle') return { ...input, label: '按钮文字' };
    if (kind === 'banner' && input.name === 'text') return { ...input, label: '主视觉说明' };
    if (kind === 'banner' && input.name === 'imageUrl') return { ...input, label: '轮播背景图片', emptyLabel: '清空背景图', hint: '留空并保存时，此 Banner 使用纯色背景。' };
    if (kind === 'nav' && input.name === 'href' && !row) return { ...input, required: true };
    return input;
  });
}

function inquiryDetails(row) {
  const details = [
    ['联系人', row.contactName],
    ['联系电话', row.contactPhone],
    ['企业或养殖场', row.companyName],
    ['地区', [row.province, row.city, row.district].filter(Boolean).join(' ')],
    ['合作意向', INTENT[row.cooperationIntent]],
    ['提交时间', formatTimestamp(row.createdAt)],
    ['同意隐私说明', row.privacyAgree ? '是' : '否'],
    ['需求描述', row.inquiryMessage]
  ];
  return node(
    'dl',
    { class: 'detail-grid full' },
    ...details.map(([label, value]) =>
      node(
        'div',
        { class: label === '需求描述' ? 'full' : '' },
        node('dt', {}, label),
        node('dd', {}, display(value))
      )
    )
  );
}

const ARTICLE_FORMATS = new Set([
  'p', 'br', 'h2', 'h3', 'strong', 'b', 'em', 'ul', 'ol', 'li', 'blockquote', 'a', 'img',
  'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td'
]);

function articleLink(value) {
  const href = value?.trim();
  if (!href || /[\\\s]/.test(href) || href.startsWith('//')) return '';
  try {
    const url = new URL(href, location.origin);
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol) || url.username || url.password) return '';
    return url.origin === location.origin ? url.pathname + url.search + url.hash : url.href;
  } catch {
    return '';
  }
}

function cleanArticleMarkup(html) {
  const source = node('template');
  source.innerHTML = html;
  function clean(parent) {
    const target = document.createDocumentFragment();
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        target.append(document.createTextNode(child.data));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      let tag = child.localName;
      if (['script', 'style', 'iframe', 'object', 'template', 'svg', 'math'].includes(tag)) continue;
      if (tag === 'i') tag = 'em';
      if (tag === 'div' && !child.querySelector('p,div,h2,h3,ul,ol,blockquote,figure,table')) tag = 'p';
      if (tag === 'a') {
        const href = articleLink(child.getAttribute('href'));
        if (href) target.append(node('a', { href }, clean(child)));
        else target.append(clean(child));
      } else if (tag === 'img') {
        const src = imageUrl(child.getAttribute('src'));
        if (src) {
          const url = new URL(src);
          target.append(node('img', { src: url.pathname + url.search, alt: child.getAttribute('alt') || '' }));
        }
      } else if (ARTICLE_FORMATS.has(tag)) {
        target.append(node(tag, {}, clean(child)));
      } else {
        target.append(clean(child));
      }
    }
    return target;
  }
  return node('div', {}, clean(source.content)).innerHTML;
}

function makeVisualEditor(wrap, id, spec, value) {
  const surface = node('div', {
    id, class: 'article-surface', contenteditable: 'true', role: 'textbox', 'aria-label': spec.label,
    'aria-multiline': 'true', 'aria-describedby': id + '-writing', 'data-placeholder': '在此撰写新闻正文…'
  });
  surface.innerHTML = cleanArticleMarkup(value);
  let remembered;

  function remember() {
    const selection = window.getSelection();
    if (selection.rangeCount && surface.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      remembered = selection.getRangeAt(0).cloneRange();
    }
  }
  function restore() {
    surface.focus();
    if (remembered && surface.contains(remembered.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(remembered);
    }
  }
  function command(name, argument) {
    restore();
    document.execCommand(name, false, argument);
    remember();
  }

  for (const type of ['input', 'keyup', 'mouseup', 'focusout']) surface.addEventListener(type, remember);
  surface.addEventListener('paste', (event) => {
    event.preventDefault();
    remember();
    const html = event.clipboardData.getData('text/html');
    if (html) command('insertHTML', cleanArticleMarkup(html));
    else command('insertText', event.clipboardData.getData('text/plain'));
  });
  surface.addEventListener('drop', (event) => event.preventDefault());

  const tools = [
    ['段落', () => command('formatBlock', 'p')],
    ['小标题', () => command('formatBlock', 'h2')],
    ['加粗', () => command('bold')],
    ['斜体', () => command('italic')],
    ['项目列表', () => command('insertUnorderedList')],
    ['编号列表', () => command('insertOrderedList')],
    ['引用', () => command('formatBlock', 'blockquote')],
    ['插入链接', () => {
      remember();
      const value = window.prompt('输入链接地址（https://… 或站内路径）');
      if (!value) return;
      const href = articleLink(value);
      if (!href) {
        feedback('editor-error', '请输入有效的链接地址。');
        return;
      }
      if (remembered && !remembered.collapsed) command('createLink', href);
      else command('insertHTML', node('a', { href }, value.trim()).outerHTML);
    }],
    ['插入图片', () => {
      remember();
      openPicker((item) => {
        const src = imageUrl(item.url);
        if (src) command('insertHTML', node('img', { src, alt: item.originalName || '正文配图' }).outerHTML);
      });
    }],
    ['撤销', () => command('undo')],
    ['重做', () => command('redo')]
  ];
  const toolbar = node('div', { class: 'rich-toolbar', role: 'group', 'aria-label': '正文格式' },
    ...tools.map(([label, action]) => {
      const control = button(label, action);
      control.addEventListener('mousedown', (event) => event.preventDefault());
      return control;
    }));
  const hint = node('small', { id: id + '-writing' },
    '选中文字后，可直接应用工具栏格式。');
  wrap.append(hint, node('div', { class: 'article-writing' }, toolbar, surface));
  const count = node('small', { class: 'content-character-count' });
  const updateCount = () => { count.textContent = Array.from(surface.textContent.trim()).length + ' 字'; };
  surface.addEventListener('input', updateCount);
  wrap.append(count);
  updateCount();
  return { wrap, read() {
    const result = cleanArticleMarkup(surface.innerHTML);
    if (result.length > spec.max) {
      const error = new Error(spec.label + '内容过长，请精简后再保存。');
      error.fieldId = id;
      throw error;
    }
    return result;
  } };
}

function makeRichInput(input) {
  const edit = [
    ['段落', '<p>', '</p>'],
    ['小标题', '<h3>', '</h3>'],
    ['加粗', '<strong>', '</strong>'],
    ['列表项', '<ul>\n<li>', '</li>\n</ul>']
  ];
  return node(
    'div',
    { class: 'rich-toolbar', 'aria-label': '富文本工具' },
    ...edit.map(([label, start, end]) =>
      button(label, () => {
        const from = input.selectionStart;
        const to = input.selectionEnd;
        const selected = input.value.slice(from, to);
        input.setRangeText(start + selected + end, from, to, 'end');
        const caret = from + start.length + selected.length;
        input.setSelectionRange(caret, caret);
        input.focus();
      })
    )
  );
}

function editorInput(spec, row) {
  const { name, label, type } = spec;
  const id = 'edit-' + name;
  const value = row?.[name] ?? spec.default ?? '';
  const wrap = node('div', {
    class: 'field' + (spec.wide ? ' full' : '') + (type === 'checkbox' ? ' check' : '')
  });
  const required = Boolean(spec.required);
  const lock = Boolean(spec.immutable && (row || name === 'kind'));
  const labelNode = node(
    'label',
    { for: id },
    label,
    required ? node('span', { class: 'required', 'aria-hidden': 'true' }, '*') : null
  );
  const props = { id, name, required, 'aria-describedby': spec.hint ? id + '-hint' : null };
  let control;
  if (type === 'checkbox') {
    control = node('input', { ...props, type: 'checkbox', checked: Boolean(value) });
    wrap.append(control, labelNode);
  } else {
    wrap.append(labelNode);
    if (type === 'article-rich') return makeVisualEditor(wrap, id, spec, value);
    if (type === 'select')
      control = node('select', { ...props, disabled: lock }, ...selectOptions(spec.options, value));
    else if (type === 'textarea' || type === 'rich') {
      control = node(
        'textarea',
        {
          ...props,
          class: type === 'rich' ? 'rich-source' : null,
          rows: spec.rows || 4,
          maxlength: spec.max
        },
        String(value)
      );
      if (type === 'rich') {
        wrap.append(
          node(
            'small',
            { id: id + '-writing' },
            '用工具插入常用格式，或输入 HTML。保存时会过滤脚本和不支持的标签。'
          ),
          makeRichInput(control)
        );
        control.setAttribute('aria-describedby', id + '-writing');
      }
    } else if (type === 'image') {
      return { wrap: makeImageField(wrap, spec, props, value), read: () => byId(id).value.trim() };
    } else {
      const inputType = type === 'tags' ? 'text' : type;
      const inputValue = type === 'tags' && Array.isArray(value) ? value.join(', ') : value;
      control = node('input', {
        ...props,
        type: inputType,
        value: inputValue,
        maxlength: type === 'number' ? null : spec.max,
        min: type === 'number' ? spec.min : null,
        max: type === 'number' ? spec.max : null,
        pattern: spec.pattern,
        readonly: lock,
        step: type === 'number' ? 1 : null
      });
    }
    wrap.append(control);
  }
  if (spec.hint) wrap.append(node('small', { id: id + '-hint' }, spec.hint));
  function read() {
    if (type === 'checkbox') return control.checked;
    if (type === 'number') return Number(control.value);
    if (type === 'tags')
      return control.value
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean);
    return control.value.trim();
  }
  return { wrap, read };
}

function mountContentEditor(editor, current, fields, groups, descriptions, renderContent) {
  const submit = byId('editor-submit');
  const draft = node('button', { type: 'submit', class: 'button secondary', value: 'draft', id: 'content-draft-submit' }, '保存草稿');
  submit.before(draft);
  const badge = node('span', { class: 'content-editor-badge' });
  const preview = node('aside', { class: 'content-preview', 'aria-label': '文章实时预览' });
  const previewCard = node('div', { class: 'content-preview-card' });
  preview.append(node('h3', {}, '前台实时预览'), previewCard);
  preview.addEventListener('click', (event) => {
    if (event.target.closest('a')) event.preventDefault();
  });
  const workspace = node('div', { class: 'content-editor-workspace full' });
  const compactView = window.matchMedia('(max-width: 780px)');
  function setPreview(visible) {
    preview.hidden = !visible;
    toggle.textContent = visible ? '收起预览' : '预览前台效果';
    toggle.setAttribute('aria-expanded', String(visible));
    workspace.classList.toggle('without-preview', !visible);
  }
  const toggle = button('预览前台效果', () => {
    setPreview(preview.hidden);
    if (!preview.hidden && compactView.matches) preview.scrollIntoView({ block: 'start' });
  });
  setPreview(!compactView.matches);

  const panels = groups.map(([label, names], index) => node('section', {
    class: 'content-editor-panel', id: 'content-panel-' + index, 'aria-labelledby': 'content-tab-' + index,
    role: 'tabpanel', hidden: index !== 0
  }, node('h3', {}, label), node('p', { class: 'content-editor-hint' }, descriptions[index]),
  node('div', { class: 'form-grid content-editor-grid' }, ...names.map((name) => fields[name]))));
  const tabs = groups.map(([label], index) => {
    const control = button(label, () => selectPanel(index));
    control.id = 'content-tab-' + index;
    control.setAttribute('role', 'tab');
    control.setAttribute('aria-controls', panels[index].id);
    return control;
  });
  function selectPanel(index) {
    panels.forEach((panel, panelIndex) => {
      const active = panelIndex === index;
      panel.hidden = !active;
      tabs[panelIndex].setAttribute('aria-selected', String(active));
      tabs[panelIndex].tabIndex = active ? 0 : -1;
    });
  }
  const tablist = node('div', { class: 'content-editor-tabs', role: 'tablist', 'aria-label': '文章编辑步骤' }, ...tabs);
  tablist.addEventListener('keydown', (event) => {
    const index = tabs.indexOf(event.target);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (index < 0 || (!step && !['Home', 'End'].includes(event.key))) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (index + step + tabs.length) % tabs.length;
    selectPanel(next);
    tabs[next].focus();
  });
  selectPanel(0);
  workspace.append(node('div', { class: 'content-editor-main' }, tablist, ...panels), preview);
  editor.replaceChildren(node('div', { class: 'content-editor-toolbar full' }, badge, toggle), workspace);

  function renderPreview() {
    const title = current.read.title();
    const status = current.read.status();
    byId('editor-title').textContent = title || ((current.row ? '编辑' : '新建') + '文章');
    badge.textContent = { draft: '草稿', published: '已发布', offline: '已下架' }[status];
    badge.dataset.status = status;
    if (!current.saving) submit.textContent = {
      draft: '保存草稿', published: '保存并发布', offline: '保存并下架'
    }[status];
    draft.hidden = status === 'draft';
    renderContent(previewCard, title);
  }
  let frame;
  function update(event) {
    current.dirty = true;
    if (current.invalidControl === event.target && event.target.validity?.valid) {
      current.invalidControl = null;
      event.target.removeAttribute('aria-invalid');
      feedback('editor-error');
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (editorState === current && byId('editor').open) renderPreview();
    });
  }
  workspace.addEventListener('input', update);
  workspace.addEventListener('change', update);
  current.revealField = (control) => {
    const index = panels.findIndex((panel) => panel.contains(control));
    if (index >= 0) selectPanel(index);
    control.scrollIntoView({ block: 'center' });
    control.focus({ preventScroll: true });
  };
  renderPreview();
}

function mountArticleEditor(editor, current, fields) {
  const groups = [
    ['基础信息', ['title', 'categoryId', 'summary', 'tags']],
    ['正文与封面', ['content', 'coverImage', 'coverAlt']],
    ['发布设置', ['status', 'publishedAt', 'isFeatured', 'isRecommended', 'isPinned']]
  ];
  const descriptions = [
    '填写读者在公司动态列表中看到的标题、分类和摘要。',
    '可粘贴已有文稿，用工具栏排版并从媒体库选择图片。',
    '设置发布时间和展示位置，新闻页只展示一篇精选。'
  ];
  mountContentEditor(editor, current, fields, groups, descriptions, (previewCard, title) => {
    const category = byId('edit-categoryId').selectedOptions[0]?.textContent;
    const cover = imageUrl(current.read.coverImage());
    const summary = current.read.summary();
    const body = node('section', { class: 'content-preview-rich news-preview-body' });
    body.innerHTML = cleanArticleMarkup(byId('edit-content').innerHTML);
    previewCard.replaceChildren(
      node('header', { class: 'content-preview-heading' },
        node('p', { class: 'news-preview-meta' }, [category, current.read.publishedAt()].filter(Boolean).join(' · ')),
        node('h4', {}, title || '文章标题'),
        summary ? node('p', {}, summary) : null),
      ...(cover ? [node('img', { class: 'news-preview-cover', src: cover, alt: current.read.coverAlt() || '' })] : []),
      body
    );
  });
}

const usesContentEditor = (key) => key === 'articles';

async function openEditor(key, row = null, newSiteKind = 'banner') {
  if (byId('editor').open) return;
  const module = config[key];
  const fields = key === 'site' ? siteEditorFields(row, newSiteKind) : module.fields;
  byId('editor').classList.toggle('content-editor', usesContentEditor(key));
  const editor = byId('editor-fields');
  const current = { key, row, read: {} };
  const editingVideo = key === 'site' && isAboutVideo(row);
  editorState = current;
  const title = row
    ? key === 'inquiries'
      ? '合作意向详情'
      : '编辑' + module.singular
    : key === 'site'
      ? newSiteKind === 'nav'
        ? '新增导航'
        : '新增首页 Banner'
      : key === 'knowledge' ? '上传知识资料' : '新建' + module.singular;
  byId('editor-title').textContent = editingVideo ? '企业简介 · 介绍视频' : key === 'site' && row ? (row.title || row.key) : title;
  byId('editor-submit').textContent = key === 'site' ? '保存配置' : key === 'articles' ? '保存文章' : key === 'knowledge' ? '保存资料' : '保存';
  byId('editor-submit').disabled = true;
  feedback('editor-error');
  editor.replaceChildren(statePanel('正在准备表单…'));
  byId('editor').showModal();
  try {
    const categories = key === 'articles' ? await loadCategories() : null;
    const provinces = key === 'farms' ? await request('/farms/provinces') : null;
    const videoSettings = editingVideo ? await loadAboutVideo() : null;
    if (editorState !== current || !byId('editor').open) return;
    if (categories && !Object.keys(categories).length) {
      throw new Error('请先在「公司动态 → 分类管理」新建分类，再编辑文章。');
    }
    const namedInputs = {};
    const inputs = fields.map((spec) => {
      if (spec.name === 'categoryId') {
        spec = { ...spec, type: 'select', options: categories };
      }
      if (spec.name === 'provinceCode') {
        spec = { ...spec, options: { '': '请选择省份', ...provinces }, default: pageState(key).provinceCode };
      }
      const values = editingVideo && row.imageUrl === LEGACY_ABOUT_POSTER ? { ...row, imageUrl: '' } : row;
      const { wrap, read } = editorInput(spec, values);
      current.read[spec.name] = read;
      namedInputs[spec.name] = wrap;
      return wrap;
    });
    let guidance = null;
    if (key === 'site') {
      const page = row ? sitePage(row) : newSiteKind === 'banner' ? 'home' : 'shared';
      const notice = page === 'archive' ? '此位置属于已隐藏的旧模板，官网当前不会显示。'
        : row?.key === 'inquiry-privacy' ? '正文留空或停用时，合作表单保留默认数据告知和必选同意框。'
        : page === 'privacy' ? '填写正文或链接后显示入口。两项均留空或停用时隐藏入口。'
        : row?.kind === 'section' ? '开启后展示已发布且标记为首页推荐的新闻。'
        : row?.kind === 'banner' ? '启用后加入轮播，数字越小越先展示。全部停用时首屏使用纯色背景。吉祥物由「首页 · 首屏吉祥物」单独控制。'
        : editingVideo ? '视频、封面和显示状态会一起保存。停用后，官网隐藏播放器。'
                : row?.key.startsWith('app-') ? '启用并填写下载链接后，点击对应应用即可打开下载页面。'
                : row?.kind === 'image'
                ? '停用会隐藏图片，重新启用可恢复。启用时清除替换才会使用模板原图。'
                : '停用会保留该配置供以后重新启用。';
      guidance = node('div', { class: 'editor-context full' }, node('strong', {}, SITE_PAGES[page]),
        node('span', {}, notice), row && previewPath(key, row) ? previewLink(previewPath(key, row), '定位前台 ↗') : null);
    }
    if (key === 'site' && namedInputs.imageUrl && !editingVideo && (!row || ['image', 'banner'].includes(row.kind))
        && (!row || sitePage(row) !== 'archive')) {
      current.read.imageFraming = mountImageFraming(namedInputs.imageUrl, row);
    }
    editor.oninput = ['site', 'knowledge'].includes(key) ? () => { current.dirty = true; } : null;
    const materialUpload = key === 'knowledge' ? mountKnowledgeImport(current, inputs, namedInputs) : null;
    if (key === 'articles') mountArticleEditor(editor, current, namedInputs);
    else editor.replaceChildren(guidance || '', materialUpload || '',
      ...(editingVideo ? [mountAboutVideo(current, videoSettings, namedInputs.imageUrl.querySelector('#edit-imageUrl'))] : []),
      ...(key === 'inquiries' ? [inquiryDetails(row)] : []), ...inputs);
    byId('editor-submit').disabled = key === 'knowledge' && !row;
    editor.querySelector('input:not([readonly]), select:not([disabled]), textarea')?.focus();
  } catch (error) {
    if (editorState === current) {
      editor.replaceChildren();
      feedback('editor-error', error.message);
    }
  }
}

function mountKnowledgeImport(current, fields, namedInputs) {
  const title = namedInputs.question.querySelector('input');
  const body = namedInputs.answer.querySelector('textarea');
  const file = node('input', { type: 'file', id: 'knowledge-material-file', accept: '.pdf,.docx,.txt,.md' });
  const status = node('small', { role: 'status' }, current.row?.sourceFile || '');
  let sourceFile = current.row?.sourceFile || '';
  current.read.sourceFile = () => sourceFile;
  if (!current.row) for (const field of fields) field.hidden = true;
  file.addEventListener('change', async () => {
    const selected = file.files[0];
    if (!selected || current.importing) return;
    file.value = '';
    const submit = byId('editor-submit');
    feedback('editor-error');
    current.importing = true;
    file.disabled = submit.disabled = true;
    status.textContent = '正在提取文字…';
    try {
      if (!/\.(pdf|docx|txt|md)$/i.test(selected.name) || selected.size > 5 * 1024 * 1024) {
        throw new Error('请选择 5 MB 以内的 PDF、DOCX、TXT 或 Markdown 文件。');
      }
      const form = new FormData();
      form.append('file', selected);
      const material = await request('/knowledge/import', { method: 'POST', body: form });
      if (editorState !== current || !byId('editor').open) return;
      if (!title.value || !current.row) title.value = material.title;
      body.value = material.text;
      sourceFile = material.fileName;
      status.textContent = sourceFile + ' · 已提取 ' + material.text.length.toLocaleString('zh-CN') + ' 字符，请校对后保存。';
      for (const field of fields) field.hidden = false;
      current.dirty = true;
      title.focus();
    } catch (error) {
      if (editorState === current) {
        feedback('editor-error', error.message);
        status.textContent = sourceFile;
      }
    } finally {
      current.importing = false;
      if (editorState === current && byId('editor').open) {
        file.disabled = false;
        submit.disabled = !current.row && !sourceFile;
      }
    }
  });
  return node('div', { class: 'field full' },
    node('label', { for: file.id }, current.row ? '选择新文件替换正文' : '选择要上传的资料'),
    file, status,
    node('small', {}, '支持有文字层的 PDF、Word（DOCX）、TXT 和 Markdown，单份最多 5 MB。系统提取文字，保存后才会更新知识库。'));
}

async function openCompanionSettings() {
  const dialog = byId('editor');
  if (dialog.open) return;
  const editor = byId('editor-fields');
  const current = { key: 'knowledge', savePath: '/companion-settings', read: {} };
  editorState = current;
  dialog.classList.remove('content-editor');
  byId('editor-title').textContent = '智能伙伴 · Agent 设置';
  byId('editor-submit').textContent = '保存设置';
  byId('editor-submit').disabled = true;
  editor.oninput = null;
  editor.replaceChildren(statePanel('正在读取设置…'));
  feedback('editor-error');
  dialog.showModal();
  try {
    const settings = await request(current.savePath);
    if (editorState !== current || !dialog.open) return;
    const specs = [
      field('enabled', '启用 DeepSeek 回答', 'checkbox', { wide: true }),
      field('industryEnabled', '允许回答蛋鸡行业常识', 'checkbox', { wide: true }),
      field('instructions', '业务指令与回答风格', 'textarea', {
        rows: 5, max: 2000, wide: true, hint: '例如，先给结论，再用两到三点说明；优先用中文。'
      }),
      field('constraints', '附加约束', 'textarea', {
        rows: 5, max: 2000, wide: true, hint: '例如，未在资料中确认的价格和合作条件，引导访客联系商务。'
      })
    ];
    editor.replaceChildren(node('p', { class: 'editor-context full', role: 'status' },
      settings.configured ? '服务器已配置 DeepSeek 凭据。可以通过官网智能伙伴试问。'
        : '服务器尚未配置 DeepSeek 凭据。请配置 API Key 后验证回答规则。'),
      ...specs.map((spec) => {
        const { wrap, read } = editorInput(spec, settings);
        current.read[spec.name] = read;
        return wrap;
      }));
    editor.oninput = () => { current.dirty = true; };
    byId('editor-submit').disabled = false;
  } catch (error) {
    if (editorState === current && dialog.open) feedback('editor-error', error.message);
  }
}

function fileControl(options = {}) {
  return node('input', { type: 'file', accept: imageAccept, ...options });
}

async function uploadFile(file) {
  if (!file) throw new Error('请选择图片文件。');
  if (
    !/\.(jpg|jpeg|png|gif|webp)$/i.test(file.name) ||
    (file.type && !imageAccept.split(',').includes(file.type))
  ) {
    throw new Error('请选择 JPEG、PNG、GIF 或 WebP 图片。');
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('图片文件最多 5 MB。');
  const form = new FormData();
  form.append('file', file);
  return request('/media', { method: 'POST', body: form });
}

function makeImageField(wrap, spec, props, value) {
  const control = node('input', { ...props, type: 'text', value, placeholder: '未选择图片' });
  const preview = node('img', { class: 'image-preview', alt: spec.label + '预览', hidden: true });
  const placeholder = node('p', { class: 'state image-preview' }, '未选择');
  function updatePreview() {
    const src = imageUrl(control.value);
    preview.hidden = !src;
    placeholder.hidden = Boolean(src);
    if (src) preview.src = src;
    else preview.removeAttribute('src');
  }
  preview.addEventListener('error', () => {
    preview.hidden = true;
    placeholder.textContent = '图片无法显示';
    placeholder.hidden = false;
  });
  function select(url) {
    control.value = url;
    control.dispatchEvent(new Event('input', { bubbles: true }));
  }
  control.addEventListener('input', () => {
    placeholder.textContent = '未选择';
    updatePreview();
  });
  const upload = fileControl({ hidden: true });
  const uploadAction = button('上传图片', () => upload.click());
  const lookup = button('从媒体库选择', () => openPicker((item) => select(item.url)));
  const reset = button(spec.emptyLabel || '清除替换', () => select(''), 'tiny');
  upload.addEventListener('change', async () => {
    if (!upload.files[0]) return;
    uploadAction.disabled = true;
    byId('editor-submit').disabled = true;
    feedback('editor-error');
    try {
      const item = await uploadFile(upload.files[0]);
      if (control.isConnected) {
        select(item.url);
        toast('图片已上传。保存表单后生效。');
      }
    } catch (error) {
      if (control.isConnected) feedback('editor-error', error.message);
    } finally {
      upload.value = '';
      uploadAction.disabled = false;
      if (control.isConnected && byId('editor').open) byId('editor-submit').disabled = false;
    }
  });
  const tools = node(
    'div',
    { class: 'image-tools' },
    control,
    node('div', { class: 'media-tools' }, uploadAction, lookup, reset, upload),
    node(
      'small',
      {},
      '支持 JPEG、PNG、GIF、WebP，最多 5 MB、1600 万像素。' + (spec.hint || '')
    )
  );
  wrap.append(node('div', { class: 'image-field' }, node('div', {}, preview, placeholder), tools));
  updatePreview();
  return wrap;
}

function openPicker(onSelect) {
  pickerState = { page: 1, pageSize: 12, q: '', onSelect, revision: 0 };
  byId('picker-query').value = '';
  byId('media-picker').showModal();
  pickerRows();
}

async function pickerRows() {
  const state = pickerState;
  const revision = ++state.revision;
  const results = byId('picker-results');
  results.replaceChildren(statePanel('正在加载媒体库…'));
  try {
    const query = { page: state.page, pageSize: state.pageSize, q: state.q };
    const data = await request('/media?' + queryOf(query));
    if (pickerState !== state || revision !== state.revision || !byId('media-picker').open) return;
    const media = data.items.length
      ? renderMedia(data.items, (item) => {
          byId('media-picker').close();
          state.onSelect(item);
        })
      : statePanel('没有符合条件的图片。可以返回表单上传。');
    results.replaceChildren(
      media,
      makePager(data, (page) => {
        state.page = page;
        pickerRows();
      })
    );
  } catch (error) {
    if (pickerState === state && revision === state.revision)
      results.replaceChildren(statePanel(error.message, pickerRows));
  }
}

function mountImageFraming(wrap, row) {
  const imageInput = wrap.querySelector('#edit-imageUrl');
  const saved = row?.imageFraming;
  const key = row?.key || '';
  const banner = !row || row.kind === 'banner' || key === 'home-closing-bg';
  const ratio = banner ? '2 / 1' : key.startsWith('home-app-') ? '4 / 3' : '16 / 9';
  const settings = node('fieldset', { class: 'image-framing' });
  const mode = node('select', { 'aria-label': '图片适配方式' },
    ...selectOptions({ template: '使用模板默认', cover: '填满裁切', contain: '完整显示' }, saved?.fit || 'template'));
  const x = node('input', { type: 'range', min: 0, max: 100, value: saved?.x ?? 50, 'aria-label': '水平取景' });
  const y = node('input', { type: 'range', min: 0, max: 100, value: saved?.y ?? 50, 'aria-label': '垂直取景' });
  const source = node('img', { alt: '', draggable: 'false' });
  const marker = node('span', { class: 'image-focus-point', 'aria-hidden': 'true' });
  const picker = node('div', { class: 'image-focus-source' }, source, marker);
  const output = node('img', { class: 'image-framing-result', alt: '取景效果示意' });
  const mobile = banner ? node('img', { class: 'image-framing-result is-mobile', alt: '窄屏取景效果示意' }) : null;
  output.style.aspectRatio = ratio;
  const images = mobile ? [output, mobile] : [output];
  const position = node('div', { class: 'image-framing-position' },
    node('label', {}, '左右位置', x), node('label', {}, '上下位置', y));
  const frames = node('div', { class: 'image-framing-frames' },
    node('figure', {}, picker, node('figcaption', {}, '点击或拖动取景点')),
    node('figure', {}, output, node('figcaption', {}, banner ? '宽屏示意' : '取景示意')),
    mobile ? node('figure', {}, mobile, node('figcaption', {}, '窄屏示意')) : null);

  function refreshPosition() {
    marker.style.left = x.value + '%';
    marker.style.top = y.value + '%';
    for (const preview of images) {
      preview.style.objectFit = mode.value;
      preview.style.objectPosition = x.value + '% ' + y.value + '%';
    }
    position.hidden = frames.hidden = mode.value === 'template';
  }

  function refreshImage() {
    const url = imageUrl(imageInput.value);
    settings.hidden = !url;
    if (url) for (const preview of [source, ...images]) preview.src = url;
    else {
      mode.value = 'template';
      x.value = y.value = 50;
      for (const preview of [source, ...images]) preview.removeAttribute('src');
    }
    refreshPosition();
  }

  function moveFocus(event) {
    const rect = source.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const percent = (offset, size) => Math.min(100, Math.max(0, Math.round(offset / size * 100)));
    x.value = percent(event.clientX - rect.left, rect.width);
    y.value = percent(event.clientY - rect.top, rect.height);
    x.dispatchEvent(new Event('input', { bubbles: true }));
  }

  picker.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    picker.setPointerCapture(event.pointerId);
    moveFocus(event);
  });
  picker.addEventListener('pointermove', (event) => {
    if (picker.hasPointerCapture(event.pointerId)) moveFocus(event);
  });
  settings.addEventListener('input', refreshPosition);
  imageInput.addEventListener('input', refreshImage);
  settings.append(node('legend', {}, '图片取景'), mode,
    node('small', {}, '填满裁切会保留取景点附近的画面，完整显示可能留白。官网会随屏幕调整画框。'),
    frames, position);
  wrap.append(settings);
  refreshImage();
  return () => mode.value === 'template' ? null : { fit: mode.value, x: Number(x.value), y: Number(y.value) };
}

async function loadAboutVideo() {
  const response = await fetch('/api/public/about-video', { cache: 'no-store' });
  if (!response.ok) throw new Error('无法读取当前视频，请关闭窗口后重试。');
  const { url } = await response.json();
  if (!/^\/(assets\/about\/intro-video|videos\/about-[0-9a-f-]{36})\.mp4$/.test(url)) {
    throw new Error('当前视频地址无效。');
  }
  return url;
}

function mountAboutVideo(current, savedUrl, poster) {
  const file = node('input', { id: 'about-video-file', type: 'file', accept: 'video/mp4,.mp4' });
  const player = node('video', { class: 'site-video-preview', controls: true, playsinline: true,
    preload: 'metadata', 'aria-label': '企业简介视频预览' });
  const status = node('small', { role: 'status' });
  player.addEventListener('error', () => { status.textContent = '此视频无法在当前浏览器预览，请检查文件或改用 H.264 MP4。'; });
  const reset = button('恢复默认视频', () => {
    file.value = '';
    current.restoreVideo = true;
    current.dirty = true;
    paint();
  });
  const undo = button('取消视频更换', () => {
    file.value = '';
    current.restoreVideo = false;
    paint();
  });
  current.videoFile = file;

  function updatePoster() {
    const custom = imageUrl(poster.value);
    const usingDefault = current.restoreVideo || !file.files[0] && savedUrl === ABOUT_VIDEO_DEFAULT;
    if (custom || usingDefault) player.poster = custom || ABOUT_VIDEO_POSTER;
    else player.removeAttribute('poster');
  }

  function paint() {
    if (current.previewUrl) URL.revokeObjectURL(current.previewUrl);
    const selected = file.files[0];
    current.previewUrl = selected ? URL.createObjectURL(selected) : '';
    player.src = current.previewUrl || (current.restoreVideo ? ABOUT_VIDEO_DEFAULT : savedUrl);
    status.textContent = selected ? '待保存 · ' + selected.name
      : current.restoreVideo ? '待保存 · 恢复默认视频'
      : savedUrl === ABOUT_VIDEO_DEFAULT ? '当前使用官网默认视频' : '当前使用已上传的视频';
    undo.hidden = !(selected || current.restoreVideo);
    reset.hidden = current.restoreVideo || !selected && savedUrl === ABOUT_VIDEO_DEFAULT;
    updatePoster();
  }
  file.addEventListener('change', () => {
    feedback('editor-error');
    try {
      if (file.files[0]) {
        validateAboutVideo(file.files[0]);
        current.restoreVideo = false;
      }
    } catch (error) {
      file.value = '';
      feedback('editor-error', error.message);
    }
    paint();
  });
  poster.addEventListener('input', updatePoster);
  paint();
  return node('div', { class: 'field full site-video-field' },
    node('label', { for: file.id }, '介绍视频'), player, status, file,
    node('small', {}, '支持 MP4，最大 20 MB。建议使用 H.264 编码。未设置封面时，替换视频会显示自身首帧。'),
    node('div', { class: 'media-tools' }, reset, undo)
  );
}

function validateAboutVideo(file) {
  if (!/\.mp4$/i.test(file.name) || file.type && file.type !== 'video/mp4') throw new Error('请选择 MP4 视频。');
  if (file.size > 20 * 1024 * 1024) throw new Error('视频不能超过 20 MB。');
}

function openUpload() {
  byId('editor').classList.remove('content-editor');
  byId('editor-fields').oninput = null;
  const upload = fileControl({ id: 'standalone-file', required: true });
  const preview = node('img', { alt: '待上传图片预览', class: 'image-preview', hidden: true });
  const state = { key: 'media', upload, previewUrl: '' };
  editorState = state;
  byId('editor-title').textContent = '上传图片';
  byId('editor-submit').textContent = '上传图片';
  byId('editor-submit').disabled = false;
  feedback('editor-error');
  byId('editor-fields').replaceChildren(
    node(
      'div',
      { class: 'field full' },
      node('label', { for: 'standalone-file' }, '图片文件'),
      upload,
      preview,
      node('small', {}, '支持 JPEG、PNG、GIF、WebP，最多 5 MB、1600 万像素。')
    )
  );
  upload.addEventListener('change', () => {
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = '';
    preview.hidden = true;
    const file = upload.files[0];
    if (file && file.size <= 5 * 1024 * 1024 && imageAccept.split(',').includes(file.type)) {
      state.previewUrl = URL.createObjectURL(file);
      preview.src = state.previewUrl;
      preview.hidden = false;
    }
  });
  byId('editor').showModal();
}

byId('editor-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const current = editorState;
  if (!current || current.saving || current.importing) return;
  const { key, row, read } = current;
  const submit = byId('editor-submit');
  const initialLabel = submit.textContent;
  const draft = byId('content-draft-submit');
  current.saving = true;
  submit.disabled = true;
  const busy = draft || current.videoFile || current.savePath;
  if (busy) {
    if (draft) draft.disabled = true;
    submit.textContent = '正在保存…';
    byId('editor-form').setAttribute('aria-busy', 'true');
    byId('editor-fields').inert = true;
  }
  feedback('editor-error');
  try {
    if (key === 'media') {
      await uploadFile(current.upload.files[0]);
    } else {
      const body = row && key === 'site' ? recordPayload(key, row) : {};
      for (const [name, value] of Object.entries(read)) body[name] = value();
      if (draft && event.submitter === draft) body.status = 'draft';
      const path = current.savePath || '/' + key + (row ? '/' + encodeURIComponent(row.id) : '');
      if (current.videoFile) {
        const form = new FormData();
        form.append('settings', new Blob([JSON.stringify(body)], { type: 'application/json' }));
        const file = current.videoFile.files[0];
        if (file) form.append('file', file);
        if (current.restoreVideo) form.append('restore', 'true');
        await request(path + '/video', { method: 'POST', body: form });
      } else {
        await request(path, { method: row || current.savePath ? 'PUT' : 'POST', body });
      }
    }
    if (key === 'site' && !row) pageState('site').pageKey = sitePage({ kind: read.kind(), key: read.key() });
    if (key !== 'media' && key !== 'inquiries') signalChange(key);
    current.dirty = false;
    if (editorState === current && byId('editor').open) byId('editor').close();
    toast(current.videoFile ? '企业简介视频配置已保存。' : key === 'media' ? '图片已上传。' : key === 'site' && !read.enabled?.()
      ? '配置已保存，当前处于停用状态。' : '已保存。');
    if (route === key) renderList(key);
    else if (route === 'overview') showOverview();
  } catch (error) {
    if (editorState === current && byId('editor').open) {
      feedback('editor-error', error.message);
      if (error.fieldId) {
        byId('editor-fields').inert = false;
        current.revealField?.(byId(error.fieldId));
      }
    }
  } finally {
    current.saving = false;
    if (editorState === current) submit.disabled = false;
    if (busy) {
      if (draft) draft.disabled = false;
      submit.textContent = initialLabel;
      byId('editor-form').removeAttribute('aria-busy');
      byId('editor-fields').inert = false;
    }
  }
});

function mayCloseEditor() {
  return !editorState?.saving && (!editorState?.dirty || window.confirm((editorState.savePath ? 'Agent 设置' : config[editorState.key].singular) + '有未保存的修改，确定离开吗？'));
}

byId('editor-form').addEventListener('invalid', (event) => {
  if (!usesContentEditor(editorState?.key)) return;
  event.preventDefault();
  if (editorState.validationPending) return;
  const current = editorState;
  current.validationPending = true;
  requestAnimationFrame(() => {
    current.validationPending = false;
    if (editorState !== current || !byId('editor').open) return;
    const control = event.target;
    current.invalidControl?.removeAttribute('aria-invalid');
    current.invalidControl = control;
    control.setAttribute('aria-invalid', 'true');
    const label = control.labels?.[0]?.textContent.replace('*', '').trim() || '字段';
    const message = control.validity.valueMissing ? '请填写' + label + '。'
      : control.validity.typeMismatch ? '请输入有效的' + label + '。' : '请检查' + label + '的格式或取值。';
    feedback('editor-error', message);
    current.revealField(control);
  });
}, true);
byId('editor').addEventListener('cancel', (event) => {
  if (!mayCloseEditor()) event.preventDefault();
});
window.addEventListener('beforeunload', (event) => {
  if (!byId('editor').open || !editorState?.dirty) return;
  event.preventDefault();
  event.returnValue = '';
});
byId('editor').addEventListener('close', () => {
  if (!byId('editor').open) {
    if (editorState?.previewUrl) URL.revokeObjectURL(editorState.previewUrl);
    editorState = null;
    byId('editor-fields').oninput = null;
    byId('content-draft-submit')?.remove();
  }
});
byId('media-picker').addEventListener('close', () => {
  if (!byId('media-picker').open) pickerState = null;
});
for (const element of document.querySelectorAll('[data-close]')) {
  element.addEventListener('click', () => {
    if (element.dataset.close !== 'editor' || mayCloseEditor()) byId(element.dataset.close).close();
  });
}

byId('picker-search').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!pickerState) return;
  pickerState.q = byId('picker-query').value.trim();
  pickerState.page = 1;
  pickerRows();
});

byId('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.submitter || event.currentTarget.querySelector('button[type=submit]');
  const values = new FormData(event.currentTarget);
  submit.disabled = true;
  feedback('login-error');
  try {
    const account = await request('/login', {
      method: 'POST',
      body: { username: String(values.get('username')).trim(), password: values.get('password') }
    });
    byId('login-password').value = '';
    revealWorkspace(account);
    byId('workspace-title').focus();
  } catch (error) {
    feedback('login-error', error.message);
  } finally {
    submit.disabled = false;
  }
});

byId('logout').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await request('/logout', { method: 'POST' });
    pages.clear();
    revealLogin();
  } catch (error) {
    if (user) toast(error.message, true);
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('hashchange', (event) => {
  if (byId('editor').open && usesContentEditor(editorState?.key)) {
    if (!mayCloseEditor()) {
      history.replaceState(history.state, '', event.oldURL);
      return;
    }
    byId('editor').close();
  }
  if (Object.hasOwn(config, location.hash.slice(1))) renderRoute(true);
});

request('/session')
  .then(revealWorkspace)
  .catch((error) => revealLogin(error.status === 401 ? '' : error.message));
