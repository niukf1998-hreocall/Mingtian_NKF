/* Company news uses published records from the same-origin CMS. */
(() => {
  "use strict";
  const { request } = window.MingtianPortal;

  window.MingtianNewsApi = {
    getCategories() {
      return request("/categories");
    },
    getFeatured() {
      return request("/news/featured");
    },
    list({ categoryId = "all", page = 1 } = {}) {
      const query = new URLSearchParams({ category: categoryId, page: String(page), pageSize: "9" });
      return request("/news?" + query);
    },
    async getBySlug(slug) {
      if (!slug) return { state: "missing", article: null };
      try {
        const article = await request("/news/" + encodeURIComponent(slug));
        return { state: "ok", article };
      } catch (error) {
        if (error.status === 404) return { state: "missing", article: null };
        throw error;
      }
    },
    getRelated(slug) {
      return request("/news/" + encodeURIComponent(slug) + "/related");
    },
  };
})();
