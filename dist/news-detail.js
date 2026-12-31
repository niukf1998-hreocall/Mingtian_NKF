/* 新闻详情：按 slug 加载同一份数据，并过滤正文中的脚本和危险链接。 */
(() => {
  "use strict";

  const api = window.MingtianNewsApi;
  const articleRoot = document.querySelector("[data-news-article]");
  const relatedRoot = document.querySelector("[data-news-related]");
  if (!api || !articleRoot || !relatedRoot) return;

  const ALLOWED = new Set(["P", "H2", "H3", "STRONG", "EM", "B", "UL", "OL", "LI", "BLOCKQUOTE", "FIGURE", "IMG", "FIGCAPTION", "A", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "BR"]);
  const params = new URLSearchParams(location.search);
  const slug = location.pathname.split("/").pop();

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
  }

  function detailHref(slug) {
    const next = new URLSearchParams();
    const category = params.get("category");
    const page = params.get("page");
    if (category) next.set("category", category);
    if (page) next.set("page", page);
    return "/news/" + encodeURIComponent(slug) + (next.size ? "?" + next.toString() : "");
  }

  function backUrl() {
    const next = new URLSearchParams();
    const category = params.get("category");
    const page = params.get("page");
    if (category) next.set("category", category);
    if (page && page !== "1") next.set("page", page);
    const query = next.toString();
    return "/news" + (query ? "?" + query : "");
  }

  function safeUrl(value, image) {
    const href = String(value || "").trim();
    if (image) return window.MingtianPortal.imageUrl(href);
    if (/^https?:\/\/[^\s"'<>]+$/i.test(href) || /^mailto:[^\s"'<>]+$/i.test(href)) return href;
    if (href.startsWith("/") && !href.startsWith("//")) return window.MingtianPortal.linkUrl(href);
    if (/^(assets\/|[a-z0-9._/-]+\.html)(?:[?#][^\s"'<>]*)?$/i.test(href)) {
      return window.MingtianPortal.linkUrl("/" + href);
    }
    return "";
  }

  function sanitize(html) {
    const source = new DOMParser().parseFromString(html, "text/html").body;
    const cleanNode = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      if (node.tagName === "SCRIPT" || node.tagName === "STYLE") return null;
      const unwrap = () => {
        const fragment = document.createDocumentFragment();
        node.childNodes.forEach((child) => {
          const clean = cleanNode(child);
          if (clean) fragment.append(clean);
        });
        return fragment;
      };
      if (!ALLOWED.has(node.tagName)) return unwrap();
      const element = document.createElement(node.tagName.toLowerCase());
      if (node.tagName === "A") {
        const href = safeUrl(node.getAttribute("href") || "");
        if (!href) return unwrap();
        element.setAttribute("href", href);
        if (/^https?:/i.test(href)) element.setAttribute("rel", "noopener noreferrer");
      }
      if (node.tagName === "IMG") {
        const src = safeUrl(node.getAttribute("src") || "", true);
        if (!src) return null;
        element.setAttribute("src", src);
        element.setAttribute("alt", node.getAttribute("alt") || "");
        element.loading = "lazy";
        element.decoding = "async";
      }
      node.childNodes.forEach((child) => {
        const clean = cleanNode(child);
        if (clean) element.append(clean);
      });
      return element;
    };
    const output = document.createElement("div");
    source.childNodes.forEach((child) => {
      const clean = cleanNode(child);
      if (clean) output.append(clean);
    });
    return output;
  }

  function setMeta(article) {
    const title = article.shareTitle || article.title;
    const description = article.shareSummary || article.summary;
    const image = window.MingtianPortal.imageUrl(article.shareImage || article.coverImage);
    document.title = title + " | 鸣添科技";
    setNamedMeta("description", description);
    setNamedMeta("og:title", title, "property");
    setNamedMeta("og:description", description, "property");
    if (image) setNamedMeta("og:image", new URL(image, location.href).href, "property");
  }

  function setNamedMeta(name, content, attribute = "name") {
    let meta = document.head.querySelector(`meta[${attribute}="${name}"]`);
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute(attribute, name);
      document.head.append(meta);
    }
    meta.setAttribute("content", content);
  }

  function cover(article) {
    const src = window.MingtianPortal.imageUrl(article.coverImage);
    if (!src) {
      return `<span class="nw-placeholder"><img src="/assets/mascot/mingming-front.png" alt="鸣添新闻封面占位"></span>`;
    }
    const fit = article.slug.startsWith("wechat-") ? ' class="nw-wechat-cover"' : "";
    return `<img${fit} src="${escapeHtml(src)}" alt="${escapeHtml(article.coverAlt || article.title)}" loading="lazy" decoding="async">`;
  }

  function renderUnavailable(message) {
    document.title = message === "该动态暂不可查看。" ? "动态暂不可查看 | 鸣添科技" : "动态暂时无法加载 | 鸣添科技";
    articleRoot.innerHTML = `<div class="nw-missing">
      <h1>${message}</h1>
      ${message === "该动态暂不可查看。" ? "" : '<button type="button" class="nw-back" data-news-retry>重试</button>'}
      <a class="nw-back" href="${backUrl()}">返回公司动态</a>
    </div>`;
    relatedRoot.hidden = true;
    relatedRoot.innerHTML = "";
  }

  function renderArticle(article) {
    setMeta(article);
    const wechat = article.slug.startsWith("wechat-");
    articleRoot.classList.toggle("nw-article--industry-insight", article.slug === "laying-hen-industry-challenges");
    articleRoot.classList.toggle("nw-article--wechat", wechat);
    const body = sanitize(article.content || "");
    const coverSrc = wechat ? window.MingtianPortal.imageUrl(article.coverImage) : "";
    const showCover = coverSrc && ![...body.querySelectorAll("img")].some((image) => image.getAttribute("src") === coverSrc);
    for (const table of wechat ? body.querySelectorAll("table") : []) {
      table.tabIndex = 0;
      table.setAttribute("aria-label", "文章表格，可横向滚动");
    }
    articleRoot.innerHTML = `<header class="nw-article-head">
      <p class="nw-meta"><span>${escapeHtml(article.categoryName)}</span><time datetime="${escapeHtml(article.publishedAt)}">${escapeHtml(article.publishedAt)}</time></p>
      <h1>${escapeHtml(article.title)}</h1>
    </header>
    ${showCover ? `<figure class="nw-wechat-hero">
      <img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(article.coverAlt || article.title)}" decoding="async">
    </figure>` : ""}
    <div class="nw-rich">${body.innerHTML}</div>
    <p class="nw-return"><a class="nw-back" href="${backUrl()}">返回公司动态</a></p>`;
  }

  function renderRelated(items) {
    if (!items.length) {
      relatedRoot.hidden = true;
      relatedRoot.innerHTML = "";
      return;
    }
    relatedRoot.hidden = false;
    relatedRoot.innerHTML = `<div class="wrap"><div class="nw-related-head">
      <div><p class="nw-kicker">RELATED NEWS</p><h2>相关动态</h2></div>
      <a class="nw-more" href="${backUrl()}">查看全部动态</a>
    </div>
    <div class="nw-grid">${items
      .map((article) => {
        const href = detailHref(article.slug);
        return `<article class="nw-card">
          <a class="nw-cover" href="${href}">${cover(article)}</a>
          <p class="nw-meta"><span>${escapeHtml(article.categoryName)}</span><time datetime="${escapeHtml(article.publishedAt)}">${escapeHtml(article.publishedAt)}</time></p>
          <h3><a href="${href}">${escapeHtml(article.title)}</a></h3>
        </article>`;
      })
      .join("")}</div></div>`;
  }

  async function render() {
    try {
      const result = await api.getBySlug(slug);
      if (result.state !== "ok" || !result.article) {
        renderUnavailable("该动态暂不可查看。");
        return;
      }
      renderArticle(result.article);
      try {
        renderRelated(await api.getRelated(result.article.slug));
      } catch (error) {
        relatedRoot.hidden = true;
        relatedRoot.innerHTML = "";
      }
    } catch (error) {
      renderUnavailable("动态暂时无法加载，请稍后再试。");
    }
  }

  articleRoot.addEventListener("click", (event) => {
    if (event.target.closest("[data-news-retry]")) render();
  });

  render();
})();
