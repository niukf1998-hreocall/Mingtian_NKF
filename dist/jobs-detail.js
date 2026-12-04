/* 职位详情：按职位 ID 读取同一份招聘数据，并过滤职责正文中的脚本。 */
(() => {
  "use strict";

  const api = window.MingtianJobsApi;
  const root = document.querySelector("[data-job-article]");
  if (!api || !root) return;

  const ALLOWED = new Set(["P", "UL", "OL", "LI", "STRONG", "EM", "B", "BR"]);
  const params = new URLSearchParams(location.search);
  const id = params.get("id") || "";

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
  }

  function backUrl() {
    const next = new URLSearchParams();
    ["q", "location", "department", "page"].forEach((key) => {
      const value = params.get(key);
      if (value) next.set(key, value);
    });
    const query = next.toString();
    return "join.html" + (query ? "?" + query : "");
  }

  function sanitize(html) {
    const source = new DOMParser().parseFromString(String(html || ""), "text/html").body;
    const cleanNode = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      if (node.tagName === "SCRIPT" || node.tagName === "STYLE") return null;
      if (!ALLOWED.has(node.tagName)) {
        const fragment = document.createDocumentFragment();
        node.childNodes.forEach((child) => {
          const clean = cleanNode(child);
          if (clean) fragment.append(clean);
        });
        return fragment;
      }
      const element = document.createElement(node.tagName.toLowerCase());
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
    return output.innerHTML;
  }

  function hasText(html) {
    const holder = document.createElement("div");
    holder.innerHTML = sanitize(html);
    return holder.textContent.trim().length > 0;
  }

  function section(title, html) {
    if (!hasText(html)) return "";
    return `<section class="jd-block"><h2>${title}</h2><div class="jd-rich">${sanitize(html)}</div></section>`;
  }

  function facts(job) {
    const fields = [
      ["工作地点", job.location],
      ["所属部门", job.departmentName],
      ["工作性质", job.employmentType],
      ["学历要求", job.education],
      ["工作经验", job.experience],
      ["薪资范围", job.salary],
      ["发布时间", job.publishedAt],
    ];
    return fields
      .filter((item) => String(item[1] || "").trim())
      .map((item) => `<div><span>${escapeHtml(item[0])}</span><strong>${escapeHtml(item[1])}</strong></div>`)
      .join("");
  }

  function mailto(email, title) {
    return "mailto:" + email + "?subject=" + encodeURIComponent("应聘" + title + " + 姓名");
  }

  function applyBlock(job, email) {
    if (!email) {
      return `<section class="jd-apply"><h2>简历投递</h2><p class="jd-mail-missing">该职位暂未公布招聘邮箱，暂时无法发送简历。</p></section>`;
    }
    const intro = `<h2>简历投递</h2><p>如您对该职位感兴趣，请将个人简历发送至招聘邮箱。</p>`;
    return `<section class="jd-apply">${intro}
      <div class="jd-mail">
        <div><span>招聘邮箱</span><strong data-job-email>${escapeHtml(email)}</strong></div>
        <div><span>邮件主题建议</span><strong>应聘职位 + 姓名</strong></div>
      </div>
      <div class="jd-actions">
        <a class="btn btn--primary" data-job-send href="${escapeHtml(mailto(email, job.title))}">发送简历</a>
        <button type="button" class="jd-copy" data-job-copy>复制招聘邮箱</button>
        <p class="jd-copy-status" data-job-copy-status role="status"></p>
      </div>
    </section>`;
  }

  function renderUnavailable() {
    document.title = "职位暂不可查看 | 鸣添科技";
    root.innerHTML = `<div class="jd-state"><h1>该职位暂不可查看。</h1><a class="jd-back" href="${backUrl()}">返回职位列表</a></div>`;
  }

  function renderClosed(job) {
    document.title = job.title + " | 鸣添科技";
    root.innerHTML = `<div class="jd-state"><h1>${escapeHtml(job.title)}</h1><p>该职位已结束招聘，感谢您的关注。</p><a class="jd-back" href="${backUrl()}">返回职位列表</a></div>`;
  }

  function renderJob(job, email) {
    document.title = job.title + " | 鸣添科技";
    const cover = window.MingtianPortal.imageUrl(job.coverImage);
    root.innerHTML = `<header class="jd-head">
        <h1>${escapeHtml(job.title)}</h1>
        <div class="jd-facts">${facts(job)}</div>
      </header>
      ${cover ? `<img class="jd-cover" src="${escapeHtml(cover)}" alt="${escapeHtml(job.coverAlt || job.title)}" />` : ""}
      ${section("岗位职责", job.responsibilities)}
      ${section("任职要求", job.requirements)}
      ${section("加分项", job.bonus)}
      ${section("福利待遇", job.benefits)}
      ${applyBlock(job, email)}
      <p class="jd-return"><a class="jd-back" href="${backUrl()}">返回职位列表</a></p>`;
  }

  function showError() {
    document.title = "招聘信息暂时无法加载 | 鸣添科技";
    root.innerHTML = `<div class="jd-state"><h1>招聘信息暂时无法加载，请稍后再试。</h1><button type="button" data-job-retry>重试</button></div>`;
  }

  async function copyEmail(email, status) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(email);
      } else {
        const field = document.createElement("textarea");
        field.value = email;
        field.setAttribute("readonly", "");
        document.body.append(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("copy");
      }
      status.textContent = "已复制招聘邮箱";
    } catch (error) {
      status.textContent = "复制失败，请手动复制";
    }
  }

  async function render() {
    try {
      const [result, settings] = await Promise.all([api.getById(id), api.getSettings()]);
      if (result.state === "closed" && result.job) {
        renderClosed(result.job);
        return;
      }
      if (result.state !== "ok" || !result.job) {
        renderUnavailable();
        return;
      }
      renderJob(result.job, api.resolveEmail(result.job, settings));
    } catch (error) {
      showError();
    }
  }

  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-job-retry]")) render();
    const copyButton = event.target.closest("[data-job-copy]");
    if (!copyButton) return;
    const email = root.querySelector("[data-job-email]")?.textContent || "";
    const status = root.querySelector("[data-job-copy-status]");
    if (email && status) copyEmail(email, status);
  });

  render();
})();
