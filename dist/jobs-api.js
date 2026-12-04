/* The vacancy list and detail share the CMS jobs contract. */
(() => {
  "use strict";
  const { request } = window.MingtianPortal;
  const pageSize = 20;

  window.MingtianJobsApi = {
    getSettings() {
      return request("/jobs/settings");
    },
    getFilters() {
      return request("/jobs/filters");
    },
    list({ q = "", location = "", department = "", page = 1 } = {}) {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (q.trim()) query.set("q", q.trim());
      if (location) query.set("location", location);
      if (department) query.set("department", department);
      return request("/jobs?" + query);
    },
    async getById(id) {
      if (!id) return { state: "missing", job: null };
      try {
        const job = await request("/jobs/" + encodeURIComponent(id));
        if (job?.status === "closed") return { state: "closed", job };
        if (job?.status === "open") return { state: "ok", job };
        return { state: "missing", job: null };
      } catch (error) {
        if (error.status === 404) return { state: "missing", job: null };
        throw error;
      }
    },
    resolveEmail(job, settings) {
      const email = String(job?.recruitmentEmail || settings?.recruitmentEmail || "").trim();
      return /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email) ? email : "";
    },
  };
})();
