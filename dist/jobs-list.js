/* 招聘列表：搜索、地点和部门筛选都从 MingtianJobsApi 读取。 */
(() => {
  "use strict";

  const api = window.MingtianJobsApi;
  const board = document.querySelector("[data-job-board]");
  const filtersRoot = document.querySelector("[data-job-filters]");
  const listRoot = document.querySelector("[data-job-list]");
  const pagerRoot = document.querySelector("[data-job-pager]");
  if (!api || !board || !filtersRoot || !listRoot || !pagerRoot) return;

  const params = new URLSearchParams(location.search);
  let keyword = params.get("q") || "";
  let place = params.get("location") || "";
  let department = params.get("department") || "";
  const requestedPage = Number(params.get("page"));
  let page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 2147483647 ? requestedPage : 1;

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
  }

  function listUrl() {
    const next = new URLSearchParams();
    if (params.has("cmsPreview")) next.set("cmsPreview", params.get("cmsPreview"));
    if (keyword.trim()) next.set("q", keyword.trim());
    if (place) next.set("location", place);
    if (department) next.set("department", department);
    if (page > 1) next.set("page", String(page));
    const query = next.toString();
    return "join.html" + (query ? "?" + query : "") + location.hash;
  }

  function detailUrl(id) {
    const next = new URLSearchParams({ id });
    if (keyword.trim()) next.set("q", keyword.trim());
    if (place) next.set("location", place);
    if (department) next.set("department", department);
    if (page > 1) next.set("page", String(page));
    return "job-detail.html?" + next.toString();
  }

  function syncUrl() {
    const next = listUrl();
    if (location.pathname.endsWith("join.html") && location.search + location.hash !== next.slice("join.html".length)) {
      history.replaceState(null, "", next);
    }
  }

  function rememberScroll() {
    sessionStorage.setItem("mt-jobs-scroll", String(scrollY));
    sessionStorage.setItem("mt-jobs-return", "1");
  }

  function meta(job) {
    const fields = [
      ["所属部门", job.departmentName],
      ["工作地点", job.location],
      ["工作性质", job.employmentType],
      ["学历要求", job.education],
      ["工作经验", job.experience],
      ["薪资范围", job.salary],
    ];
    const parts = fields
      .filter((item) => String(item[1] || "").trim())
      .map((item) => `<span>${escapeHtml(item[0])}：${escapeHtml(item[1])}</span>`);
    if (job.publishedAt) parts.push(`<time datetime="${escapeHtml(job.publishedAt)}">发布时间：${escapeHtml(job.publishedAt)}</time>`);
    return parts.join("");
  }

  function renderFilters(filters, totalOpen) {
    filtersRoot.hidden = totalOpen === 0;
    if (!totalOpen) {
      filtersRoot.innerHTML = "";
      delete filtersRoot.dataset.signature;
      return;
    }
    if (place && !filters.locations.includes(place)) place = "";
    if (department && !filters.departments.includes(department)) department = "";
    const locationField =
      filters.locations.length > 1
        ? `<label>工作地点<select data-job-location><option value="">全部工作地点</option>${filters.locations
            .map((item) => `<option value="${escapeHtml(item)}"${item === place ? " selected" : ""}>${escapeHtml(item)}</option>`)
            .join("")}</select></label>`
        : "";
    const departmentField =
      filters.departments.length > 1
        ? `<label>所属部门<select data-job-department><option value="">全部所属部门</option>${filters.departments
            .map((item) => `<option value="${escapeHtml(item)}"${item === department ? " selected" : ""}>${escapeHtml(item)}</option>`)
            .join("")}</select></label>`
        : "";
    const signature = totalOpen + "|" + filters.locations.join("|") + "|" + filters.departments.join("|");
    if (filtersRoot.dataset.signature === signature) {
      const search = filtersRoot.querySelector("[data-job-search]");
      const placeSelect = filtersRoot.querySelector("[data-job-location]");
      const departmentSelect = filtersRoot.querySelector("[data-job-department]");
      if (search && document.activeElement !== search) search.value = keyword;
      if (placeSelect) placeSelect.value = place;
      if (departmentSelect) departmentSelect.value = department;
      return;
    }
    filtersRoot.dataset.signature = signature;
    filtersRoot.innerHTML = `<label class="jb-search">职位名称<input type="search" data-job-search value="${escapeHtml(keyword)}" placeholder="搜索职位名称关键词"></label>${locationField}${departmentField}`;
  }

  function renderList(result, notice) {
    const note = notice ? `<p class="jb-note" data-cms-contact="recruitment-notice">${escapeHtml(notice)}</p>` : "";
    if (!result.total && !keyword.trim() && !place && !department) {
      listRoot.innerHTML = note + `<p class="jb-empty">暂无开放岗位，敬请关注鸣添后续招聘动态。</p>`;
      return;
    }
    if (!result.items.length) {
      listRoot.innerHTML = note + `<div class="jb-empty"><p>当前筛选条件下暂无匹配岗位。</p><button type="button" data-job-reset>重置筛选条件</button></div>`;
      return;
    }
    listRoot.innerHTML =
      note +
      `<div class="jb-rows">${result.items
        .map((job) => {
          const href = detailUrl(job.id);
          return `<article class="jb-row">
            <div>
              <h3><a href="${href}">${escapeHtml(job.title)}</a></h3>
              <p class="jb-meta">${meta(job)}</p>
            </div>
            <a class="jb-open" href="${href}">查看详情</a>
          </article>`;
        })
        .join("")}</div>`;
  }

  function renderPager(result) {
    const pages = Math.ceil(result.total / result.pageSize);
    pagerRoot.hidden = pages < 2;
    if (pagerRoot.hidden) {
      pagerRoot.replaceChildren();
      return;
    }
    pagerRoot.innerHTML = `
      <button type="button" data-job-page="previous" ${page === 1 ? "disabled" : ""}>上一页</button>
      <span aria-live="polite">第 ${page} 页，共 ${pages} 页</span>
      <button type="button" data-job-page="next" ${page === pages ? "disabled" : ""}>下一页</button>`;
  }

  function showError() {
    filtersRoot.hidden = true;
    pagerRoot.hidden = true;
    listRoot.innerHTML = `<div class="jb-empty"><p>招聘信息暂时无法加载，请稍后再试。</p><button type="button" data-job-retry>重试</button></div>`;
  }

  let requestId = 0;

  let stable;

  async function render() {
    const current = ++requestId;
    try {
      if (!stable) {
        const [settings, filters, opened] = await Promise.all([api.getSettings(), api.getFilters(), api.list({})]);
        if (current !== requestId) return;
        stable = { settings, filters, total: opened.total };
      }
      const locations = stable.filters.locations || [];
      const departments = stable.filters.departments || [];
      if (place && !locations.includes(place)) place = "";
      if (department && !departments.includes(department)) department = "";
      const result = await api.list({ q: keyword, location: place, department, page });
      if (current !== requestId) return;
      const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
      if (page > pages) {
        page = pages;
        return render();
      }
      renderFilters(stable.filters, stable.total);
      renderList(result, stable.settings.notice);
      renderPager(result);
      syncUrl();
    } catch (error) {
      if (current !== requestId) return;
      stable = null;
      showError();
    }
  }

  let searchTimer = 0;
  filtersRoot.addEventListener("input", (event) => {
    if (!event.target.matches("[data-job-search]")) return;
    keyword = event.target.value;
    page = 1;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(render, 250);
  });
  filtersRoot.addEventListener("change", (event) => {
    if (event.target.matches("[data-job-location]") && place !== event.target.value) {
      place = event.target.value;
      page = 1;
      render();
    }
    if (event.target.matches("[data-job-department]") && department !== event.target.value) {
      department = event.target.value;
      page = 1;
      render();
    }
  });
  listRoot.addEventListener("click", (event) => {
    if (event.target.closest("[data-job-reset]")) {
      keyword = "";
      place = "";
      department = "";
      page = 1;
      render();
      return;
    }
    if (event.target.closest("[data-job-retry]")) {
      render();
      return;
    }
    if (event.target.closest("a")) rememberScroll();
  });
  pagerRoot.addEventListener("click", (event) => {
    const button = event.target.closest("[data-job-page]");
    if (!button || button.disabled) return;
    page += button.dataset.jobPage === "next" ? 1 : -1;
    render().then(() => {
      const direction = button.dataset.jobPage;
      const next = pagerRoot.querySelector(`[data-job-page="${direction}"]:not([disabled])`);
      (next || pagerRoot.querySelector("button:not([disabled])"))?.focus({ preventScroll: true });
      board.scrollIntoView({ block: "start" });
    });
  });
  window.addEventListener("pageshow", () => {
    if (sessionStorage.getItem("mt-jobs-return") !== "1") return;
    sessionStorage.removeItem("mt-jobs-return");
    const top = Number(sessionStorage.getItem("mt-jobs-scroll")) || 0;
    requestAnimationFrame(() => scrollTo(0, top));
  });

  render();
})();
