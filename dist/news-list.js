/* 公司动态列表：分类筛选、分页和重点新闻都从 MingtianNewsApi 读取。 */
(() => {
  "use strict";

  const api = window.MingtianNewsApi;
  const featuredRoot = document.querySelector("[data-news-featured]");
  const tabsRoot = document.querySelector("[data-news-tabs]");
  const listRoot = document.querySelector("[data-news-list]");
  const pagerRoot = document.querySelector("[data-news-pager]");
  if (!api || !tabsRoot || !listRoot || !pagerRoot) return;

  const params = new URLSearchParams(location.search);
  let category = params.get("category") || categoryFromHash() || "all";
  const requestedPage = Number(params.get("page"));
  let page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 2147483647 ? requestedPage : 1;

  function categoryFromHash() {
    const hash = location.hash.replace("#", "");
    return ["company", "industry", "business"].includes(hash) ? hash : "";
  }

  function listUrl() {
    const next = new URLSearchParams();
    if (params.has("cmsPreview")) next.set("cmsPreview", params.get("cmsPreview"));
    if (category !== "all") next.set("category", category);
    if (page > 1) next.set("page", String(page));
    const query = next.toString();
    return "/news" + (query ? "?" + query : "") + location.hash;
  }

  function detailUrl(slug) {
    const next = new URLSearchParams();
    if (category !== "all") next.set("category", category);
    if (page > 1) next.set("page", String(page));
    return "/news/" + encodeURIComponent(slug) + (next.size ? "?" + next.toString() : "");
  }

  function rememberScroll() {
    sessionStorage.setItem("mt-news-scroll", String(scrollY));
    sessionStorage.setItem("mt-news-return", "1");
  }

  function cover(article) {
    const src = window.MingtianPortal.imageUrl(article.coverImage);
    if (!src) {
      return `<span class="nw-placeholder"><img src="assets/mascot/mingming-front.png" alt="鸣添新闻封面占位"></span>`;
    }
    const fit = article.slug.startsWith("wechat-") ? ' class="nw-wechat-cover"' : "";
    return `<img${fit} src="${escapeAttr(src)}" alt="${escapeAttr(article.coverAlt || article.title)}" loading="lazy" decoding="async">`;
  }

  function escapeAttr(value) {
    return String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
  }

  function card(article) {
    const href = detailUrl(article.slug);
    return `<article class="nw-card">
      <a class="nw-cover" href="${href}">${cover(article)}</a>
      <p class="nw-meta"><span>${escapeAttr(article.categoryName)}</span><time datetime="${escapeAttr(article.publishedAt)}">${escapeAttr(article.publishedAt)}</time></p>
      <h3><a href="${href}">${escapeAttr(article.title)}</a></h3>
      <p class="nw-summary">${escapeAttr(article.summary)}</p>
      <a class="nw-more" href="${href}">阅读全文</a>
    </article>`;
  }

  function renderFeatured(article) {
    if (!featuredRoot) return;
    if (!article) {
      featuredRoot.hidden = true;
      featuredRoot.innerHTML = "";
      return;
    }
    const href = detailUrl(article.slug);
    featuredRoot.hidden = false;
    featuredRoot.innerHTML = `<div class="wrap">
      <p class="nw-kicker">FEATURED NEWS</p>
      <h2>聚焦鸣添</h2>
      <div class="nw-feature">
        <a class="nw-cover" href="${href}">${cover(article)}</a>
        <div>
          <p class="nw-meta"><span>${escapeAttr(article.categoryName)}</span><time datetime="${escapeAttr(article.publishedAt)}">${escapeAttr(article.publishedAt)}</time></p>
          <h3><a href="${href}">${escapeAttr(article.title)}</a></h3>
          <p class="nw-summary">${escapeAttr(article.summary)}</p>
          <a class="nw-more" href="${href}">阅读全文</a>
        </div>
      </div>
    </div>`;
  }

  function renderTabs(categories) {
    const items = [{ id: "all", name: "全部" }, ...categories];
    if (!items.some((item) => item.id === category)) category = "all";
    tabsRoot.innerHTML = items
      .map(
        (item) =>
          `<button type="button" role="tab" data-category="${escapeAttr(item.id)}" aria-selected="${item.id === category ? "true" : "false"}">${escapeAttr(item.name)}</button>`,
      )
      .join("");
  }

  function renderList(result) {
    if (!result.items.length) {
      listRoot.innerHTML = `<p class="nw-empty">暂无相关动态，敬请关注。</p>`;
      return;
    }
    listRoot.innerHTML = `<div class="nw-grid">${result.items.map(card).join("")}</div>`;
  }

  function renderPager(result) {
    const pages = Math.ceil(result.total / result.pageSize);
    if (pages <= 1) {
      pagerRoot.hidden = true;
      pagerRoot.innerHTML = "";
      return;
    }
    const current = Math.min(result.page, pages);
    page = current;
    const buttons = [`<button type="button" data-page="${current - 1}" ${current === 1 ? "disabled" : ""}>上一页</button>`];
    for (let index = 1; index <= pages; index += 1) {
      buttons.push(
        `<button type="button" data-page="${index}" ${index === current ? 'aria-current="page"' : ""}>${index}</button>`,
      );
    }
    buttons.push(`<button type="button" data-page="${current + 1}" ${current === pages ? "disabled" : ""}>下一页</button>`);
    pagerRoot.hidden = false;
    pagerRoot.innerHTML = buttons.join("");
  }

  function showError() {
    if (featuredRoot) {
      featuredRoot.hidden = true;
      featuredRoot.innerHTML = "";
    }
    listRoot.innerHTML = `<p class="nw-empty">动态暂时无法加载，请稍后再试。</p>`;
    pagerRoot.hidden = true;
    pagerRoot.innerHTML = "";
  }

  let requestId = 0;
  let stable;

  async function render() {
    const current = ++requestId;
    try {
      if (!stable) {
        const [categories, featured] = await Promise.all([api.getCategories(), api.getFeatured()]);
        if (current !== requestId) return;
        stable = { categories, featured };
      }
      const known = new Set(["all", ...stable.categories.map((item) => item.id)]);
      if (!known.has(category)) category = "all";
      const result = await api.list({ categoryId: category, page });
      if (current !== requestId) return;
      const pages = Math.max(1, Math.ceil((result.total || 0) / (result.pageSize || 9)));
      if (page > pages) {
        page = pages;
        return render();
      }
      renderTabs(stable.categories);
      renderFeatured(category === "all" ? stable.featured : null);
      renderList(result);
      renderPager(result);
      const nextUrl = listUrl();
      if (location.pathname === "/news" && location.search + location.hash !== nextUrl.slice("/news".length)) {
        history.replaceState(null, "", nextUrl);
      }
    } catch (error) {
      if (current !== requestId) return;
      stable = null;
      showError();
    }
  }

  function selectCategory(nextCategory) {
    category = nextCategory;
    page = 1;
    render().then(() => tabsRoot.querySelector(`[data-category="${CSS.escape(category)}"]`)?.focus());
  }

  tabsRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button || button.dataset.category === category) return;
    selectCategory(button.dataset.category);
  });
  tabsRoot.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const buttons = [...tabsRoot.querySelectorAll("[data-category]")];
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    selectCategory(buttons[(index + step + buttons.length) % buttons.length].dataset.category);
  });

  pagerRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button || button.disabled) return;
    page = Number(button.dataset.page);
    render().then(() => document.getElementById("latest-news")?.scrollIntoView({ block: "start" }));
  });

  listRoot.parentElement.addEventListener("click", (event) => {
    if (event.target.closest("a")) rememberScroll();
  });
  featuredRoot?.addEventListener("click", (event) => {
    if (event.target.closest("a")) rememberScroll();
  });

  addEventListener("pageshow", () => {
    if (sessionStorage.getItem("mt-news-return") !== "1") return;
    sessionStorage.removeItem("mt-news-return");
    const saved = Number(sessionStorage.getItem("mt-news-scroll"));
    if (Number.isFinite(saved)) scrollTo(0, saved);
  });

  render();
})();
