/* 招聘数据接口。未配置 MINGTIAN_JOBS_ENDPOINT 时公开页面保持空态；配置后请求后台，失败不回退本地数据。 */
(() => {
  "use strict";

  function mock() {
    return window.MINGTIAN_JOBS_MOCK || { recruitmentEmail: "", notice: "", jobs: [] };
  }

  function endpoint() {
    return window.MINGTIAN_JOBS_ENDPOINT || "";
  }

  function stamp(job) {
    return Date.parse((job.publishedAt || "") + "T00:00:00") || 0;
  }

  function byDisplay(a, b) {
    return (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0) || stamp(b) - stamp(a);
  }

  function isOpen(job) {
    return job.status === "open";
  }

  function openJobs() {
    return mock().jobs.filter(isOpen).sort(byDisplay);
  }

  async function remote(path) {
    const response = await fetch(endpoint() + path, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      const error = new Error("JOBS_API_FAILED");
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  function unique(values) {
    return [...new Set(values.filter(Boolean))];
  }

  window.MingtianJobsApi = {
    usesMock() {
      return !endpoint();
    },
    async getSettings() {
      if (endpoint()) return remote("/jobs/settings");
      return {
        recruitmentEmail: String(mock().recruitmentEmail || "").trim(),
        notice: mock().notice || "",
      };
    },
    async getFilters() {
      if (endpoint()) return remote("/jobs/filters");
      const jobs = openJobs();
      return {
        locations: unique(jobs.map((job) => job.location)),
        departments: unique(jobs.map((job) => job.departmentName)),
      };
    },
    async list(query = {}) {
      const keyword = String(query.q || "").trim().toLowerCase();
      const location = query.location || "";
      const department = query.department || "";
      if (endpoint()) {
        const next = new URLSearchParams();
        if (keyword) next.set("q", keyword);
        if (location) next.set("location", location);
        if (department) next.set("department", department);
        const search = next.toString();
        return remote("/jobs" + (search ? "?" + search : ""));
      }
      let items = openJobs();
      if (keyword) items = items.filter((job) => String(job.title).toLowerCase().includes(keyword));
      if (location) items = items.filter((job) => job.location === location);
      if (department) items = items.filter((job) => job.departmentName === department);
      return { items, total: items.length };
    },
    async getById(id) {
      if (endpoint()) {
        try {
          const job = await remote("/jobs/" + encodeURIComponent(id));
          if (!job || job.status === "draft") return { state: "missing", job: null };
          if (job.status === "closed") return { state: "closed", job };
          if (job.status !== "open") return { state: "missing", job: null };
          return { state: "ok", job };
        } catch (error) {
          if (error.status === 404) return { state: "missing", job: null };
          throw error;
        }
      }
      const job = mock().jobs.find((item) => item.id === id);
      if (!job || job.status === "draft") return { state: "missing", job: null };
      if (job.status === "closed") return { state: "closed", job };
      if (job.status !== "open") return { state: "missing", job: null };
      return { state: "ok", job };
    },
    resolveEmail(job, settings) {
      return String((job && job.recruitmentEmail) || (settings && settings.recruitmentEmail) || "").trim();
    },
  };
})();
