/* 公司动态数据接口。未配置 MINGTIAN_NEWS_ENDPOINT 时公开页面保持空态；配置后请求后台，失败时不回退本地数据。 */
(() => {
  "use strict";

  const PAGE_SIZE = 9;

  function mock() {
    return window.MINGTIAN_NEWS_MOCK || { categories: [], articles: [] };
  }

  function stamp(article) {
    return Date.parse(article.publishedAt + "T00:00:00");
  }

  function isPublic(article, at) {
    return article.status === "published" && stamp(article) <= at;
  }

  function byDate(a, b) {
    return stamp(b) - stamp(a) || String(b.id).localeCompare(String(a.id));
  }

  function featuredOf(articles, at) {
    return articles.filter((item) => item.isFeatured && isPublic(item, at)).sort(byDate)[0] || null;
  }

  function endpoint() {
    return window.MINGTIAN_NEWS_ENDPOINT || "";
  }

  async function remote(path) {
    const response = await fetch(endpoint() + path, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      const error = new Error("NEWS_API_FAILED");
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  function unavailable(article) {
    if (!article) return "missing";
    if (article.status === "draft") return "draft";
    if (article.status === "offline") return "offline";
    if (article.status === "published" && stamp(article) > Date.now()) return "scheduled";
    if (article.status !== "published") return "unavailable";
    return "";
  }

  window.MingtianNewsApi = {
    pageSize: PAGE_SIZE,
    usesMock() {
      return !endpoint();
    },
    async getCategories() {
      if (endpoint()) return remote("/categories");
      return mock().categories.map((item) => ({ ...item }));
    },
    async getFeatured() {
      if (endpoint()) return remote("/news/featured");
      return featuredOf(mock().articles, Date.now());
    },
    async list({ categoryId = "all", page = 1 } = {}) {
      const currentPage = Math.max(1, Number(page) || 1);
      if (endpoint()) {
        const query = new URLSearchParams({
          category: categoryId,
          page: String(currentPage),
          pageSize: String(PAGE_SIZE),
        });
        return remote("/news?" + query.toString());
      }
      const at = Date.now();
      const featured = featuredOf(mock().articles, at);
      let items = mock().articles.filter((item) => isPublic(item, at) && item.id !== featured?.id);
      if (categoryId && categoryId !== "all") items = items.filter((item) => item.categoryId === categoryId);
      items.sort(byDate);
      const start = (currentPage - 1) * PAGE_SIZE;
      return {
        items: items.slice(start, start + PAGE_SIZE),
        total: items.length,
        page: currentPage,
        pageSize: PAGE_SIZE,
      };
    },
    async getBySlug(slug) {
      if (endpoint()) {
        try {
          const article = await remote("/news/" + encodeURIComponent(slug));
          return { state: "ok", article };
        } catch (error) {
          if (error.status === 404) return { state: "missing", article: null };
          throw error;
        }
      }
      const article = mock().articles.find((item) => item.slug === slug || item.id === slug);
      const state = unavailable(article);
      return { state: state || "ok", article: state ? null : article };
    },
    async getRelated(slug) {
      if (endpoint()) return remote("/news/" + encodeURIComponent(slug) + "/related");
      const at = Date.now();
      const current = mock().articles.find((item) => item.slug === slug || item.id === slug);
      if (!current || unavailable(current)) return [];
      const pool = mock().articles.filter((item) => isPublic(item, at) && item.id !== current.id).sort(byDate);
      const same = pool.filter((item) => item.categoryId === current.categoryId);
      const rest = pool.filter((item) => item.categoryId !== current.categoryId);
      return [...same, ...rest].slice(0, 3);
    },
  };
})();
