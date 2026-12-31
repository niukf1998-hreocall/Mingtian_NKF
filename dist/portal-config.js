/* Same-origin CMS configuration. The checked-in HTML and CSS provide the static fallback. */
(() => {
  "use strict";

  async function request(path, options = {}) {
    const response = await fetch("/api/public" + path, {
      cache: "no-store",
      ...options,
      headers: { Accept: "application/json", ...options.headers },
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const error = new Error(payload?.message || "暂时无法连接服务。");
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  function localUrl(value) {
    try {
      const url = new URL(value, location.origin + "/");
      return url.origin === location.origin && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  function imageUrl(value) {
    if (!/^(?:\/?assets\/|\/uploads\/)/.test(value || "")) return "";
    const url = localUrl(value);
    return url && /^\/(assets|uploads)\/[a-z0-9/_-][a-z0-9/._-]*\.(avif|webp|png|jpe?g|gif|svg)$/i.test(url.pathname)
      ? url.pathname + url.search
      : "";
  }

  function linkUrl(value) {
    if (typeof value !== "string" || !value || /[\\\s<>"']/.test(value)) return "";
    if (!value.startsWith("//")) {
      const url = localUrl(value);
      if (url) {
        const path = url.pathname.replace(/^\/(index|solutions|ecosystem|about|news|join|contact)\.html$/, (_, page) =>
          page === "index" ? "/" : "/" + page);
        return path + url.search + url.hash;
      }
    }
    if (!/^https:\/\//i.test(value)) return "";
    try {
      const url = new URL(value);
      return url.hostname && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  const preview = new URLSearchParams(location.search).get("cmsPreview");
  const siteChange = "mingtian:site-changed";
  const contentChange = "mingtian:content-changed";
  function updatePage() {
    const form = document.getElementById("inquiry-form");
    const editingInquiry = form && [...form.elements].some((field) =>
      field.checked || (["text", "tel", "textarea", "select-one"].includes(field.type) && field.value));
    if (!preview && editingInquiry) {
      if (document.querySelector("[data-cms-refresh]")) return;
      const notice = document.createElement("aside");
      notice.className = "cms-preview-note";
      notice.dataset.cmsRefresh = "";
      notice.setAttribute("role", "status");
      notice.textContent = "站点内容已更新，提交表单后可刷新页面。";
      document.body.append(notice);
      return;
    }
    location.reload();
  }
  window.addEventListener("storage", (event) => {
    if (event.newValue && (event.key === siteChange || (preview && event.key === contentChange))) {
      updatePage();
    }
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) updatePage();
  });

  const site = request("/site")
    .then((rows) => Array.isArray(rows) ? rows : [])
    .catch(() => []);
  window.MingtianPortal = { request, imageUrl, linkUrl, site, applyFraming, addPolicy };

  function applyNavigation(rows) {
    if (!rows.length) return;
    const settings = new Map(rows.map((row) => [row.key, row]));
    const fallbackOrder = ["index", "solutions", "ecosystem", "about", "news", "join"];
    document.querySelectorAll(".desktop-nav, .mobile-panel").forEach((nav) => {
      const links = new Map();
      nav.querySelectorAll("a:not(.platform-link)").forEach((anchor) => {
        const key = (anchor.getAttribute("href").split("#", 1)[0].replace(/^\//, "") || "index");
        if (key !== "contact") links.set(key, anchor);
      });
      for (const row of rows) {
        if (row.key !== "contact" && !links.has(row.key) && row.enabled && linkUrl(row.href)) {
          links.set(row.key, document.createElement("a"));
        }
      }
      const ordered = [...links].sort(([a], [b]) => {
        const order = (key) => settings.get(key)?.sortOrder ?? ((fallbackOrder.indexOf(key) + 1) * 10);
        return order(a) - order(b);
      });
      const before = nav.querySelector(".platform-link");
      for (const [key, anchor] of ordered) {
        const row = settings.get(key);
        anchor.dataset.cmsNav = key;
        if (row) {
          anchor.hidden = !row.enabled;
          if (row.title) anchor.textContent = row.title;
          if (linkUrl(row.href)) anchor.href = linkUrl(row.href);
        }
        nav.insertBefore(anchor, before);
      }
    });
    const contact = settings.get("contact");
    if (contact) {
      document.querySelectorAll('.site-header a[href="/contact"], .site-header a[href="/contact#cooperate"]').forEach((anchor) => {
        anchor.dataset.cmsNav = "contact";
        anchor.hidden = !contact.enabled;
        if (contact.title) anchor.textContent = contact.title;
        const href = linkUrl(contact.href);
        if (href) anchor.href = href === "/contact" ? href + "#cooperate" : href;
      });
    }
  }

  function applyFraming(node, framing, background = false) {
    const prefix = background ? "background" : "object";
    const sizing = background ? "background-size" : "object-fit";
    const valid = framing && ["cover", "contain"].includes(framing.fit)
      && [framing.x, framing.y].every((value) => Number.isInteger(value) && value >= 0 && value <= 100);
    if (valid) {
      node.style.setProperty(sizing, framing.fit);
      node.style.setProperty(prefix + "-position", `${framing.x}% ${framing.y}%`);
    } else if (background) {
      node.style.removeProperty(sizing);
      node.style.removeProperty(prefix + "-position");
    }
  }

  function applyImage(node, row, background = false, restoreOriginal = true) {
    const version = String((Number(node.dataset.cmsImageVersion) || 0) + 1);
    node.dataset.cmsImageVersion = version;
    if (row?.enabled === false) {
      if (background) node.style.removeProperty("--cms-image");
      else {
        node.hidden = true;
        node.removeAttribute("src");
        node.removeAttribute("srcset");
      }
      return;
    }

    applyFraming(node, row?.imageFraming, background);
    const url = imageUrl(row?.imageUrl);
    const fallback = background && restoreOriginal ? imageUrl(node.dataset.cmsDefaultBackground) : "";
    const selected = url || fallback;
    if (!selected) {
      if (background) node.style.removeProperty("--cms-image");
      return;
    }
    if (!background && localUrl(node.getAttribute("src"))?.pathname === localUrl(selected)?.pathname) {
      if (row?.imageAlt) node.alt = row.imageAlt;
      return;
    }
    if (background) node.style.removeProperty("--cms-image");
    const image = new Image();
    image.onload = () => {
      if (node.dataset.cmsImageVersion !== version) return;
      if (background) node.style.setProperty("--cms-image", `url("${selected}")`);
      else {
        node.src = selected;
        node.alt = row?.imageAlt || node.alt;
      }
    };
    image.onerror = () => {
      if (background && fallback && selected !== fallback && node.dataset.cmsImageVersion === version) {
        node.style.setProperty("--cms-image", `url("${fallback}")`);
      }
    };
    image.src = selected;
  }

  function applyBanners(rows) {
    const hero = document.getElementById("home");
    const active = rows.filter((row) => row.enabled);
    if (!hero) return;
    if (!active.length) {
      applyImage(hero, null, true, !rows.length);
      return;
    }
    const heading = hero.querySelector("h1");
    const lead = hero.querySelector(".lead");
    const button = hero.querySelector(".hero-actions .btn--primary");
    const title = heading.textContent;
    const accent = heading.querySelector(".blue");
    const fallbackLead = lead.textContent.trim();
    const fallbackButton = button.textContent;
    const fallbackHref = button.getAttribute("href");
    const requested = active.findIndex((row) => preview === "banner:" + row.key);
    let index = Math.max(0, requested);

    function render() {
      const row = active[index];
      const nextTitle = row.title || title;
      if (heading.textContent !== nextTitle) {
        if (nextTitle.endsWith(accent.textContent)) {
          heading.replaceChildren(nextTitle.slice(0, -accent.textContent.length), accent);
        } else {
          heading.textContent = nextTitle;
        }
      }
      const nextLead = row.text || fallbackLead;
      if (lead.textContent.trim() !== nextLead) lead.textContent = nextLead;
      const nextLabel = row.subtitle || fallbackButton;
      if (button.textContent !== nextLabel) button.textContent = nextLabel;
      button.href = linkUrl(row.href) || fallbackHref;
      applyImage(hero, row, true, false);
      if (active.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        heading.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 220 });
      }
    }

    render();
    if (active.length < 2) return;

    const controls = document.createElement("div");
    controls.className = "cms-banner-controls";
    controls.setAttribute("aria-label", "首屏轮播");
    const previous = document.createElement("button");
    previous.type = "button";
    previous.textContent = "上一张";
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "下一张";
    const counter = document.createElement("span");
    counter.setAttribute("role", "status");
    const updateCounter = () => { counter.textContent = `${index + 1} / ${active.length}`; };
    function move(step) {
      index = (index + step + active.length) % active.length;
      render();
      updateCounter();
    }
    previous.addEventListener("click", () => move(-1));
    next.addEventListener("click", () => move(1));
    updateCounter();
    controls.append(previous, counter, next);
    hero.querySelector(".hero-content").append(controls);
  }

  async function applyHomeNews(row) {
    const section = document.getElementById("updates");
    if (!section || !row?.enabled) return;
    const list = section.querySelector("[data-home-news]");
    try {
      const stories = await request("/news/recommended");
      for (const story of stories) {
        const link = document.createElement("a");
        link.className = "tile jump-card";
        link.href = "/news/" + encodeURIComponent(story.slug);
        const title = document.createElement("h3");
        title.textContent = story.title;
        const summary = document.createElement("p");
        summary.textContent = story.summary;
        link.append(title, summary);
        list.append(link);
      }
      if (!stories.length) {
        const note = document.createElement("p");
        note.textContent = "暂无推荐动态，敬请关注。";
        list.append(note);
      }
    } catch {
      const note = document.createElement("p");
      note.textContent = "动态暂时无法加载，请稍后再试。";
      list.append(note);
    }
    section.hidden = false;
  }

  function applyBusinessContact(row) {
    const root = document.querySelector("[data-business-contact]");
    if (!root || !row?.enabled || !(row.text || row.subtitle || row.href)) return;
    const card = document.createElement("div");
    card.className = "ct-form cms-business-card";
    const heading = document.createElement("h2");
    heading.textContent = row.title || "商务联系";
    card.append(heading);
    for (const value of [row.subtitle, row.text]) {
      if (!value) continue;
      const copy = document.createElement("p");
      copy.textContent = value;
      card.append(copy);
    }
    const href = linkUrl(row.href);
    if (href) {
      const link = document.createElement("a");
      link.className = "text-link";
      link.href = href;
      link.textContent = "查看详情";
      card.append(link);
    }
    root.append(card);
    root.hidden = false;
  }

  function applyRecruitmentContacts(entries) {
    const cards = [...document.querySelectorAll("[data-recruitment-contact]")];
    if (!cards.length) return;
    const empty = document.querySelector("[data-recruitment-empty]");
    const updateEmpty = () => { empty.hidden = cards.some((card) => !card.hidden); };
    for (const card of cards) {
      const key = card.dataset.recruitmentContact;
      const row = entries.get("contact:" + key);
      if (!row?.enabled) continue;
      if (key === "recruitment-qr") {
        const url = imageUrl(row.imageUrl);
        if (!url) continue;
        const image = card.querySelector("img");
        image.addEventListener("error", () => {
          card.hidden = true;
          updateEmpty();
        }, { once: true });
        image.src = url;
      } else {
        const email = key === "recruitment-email";
        const value = row.text;
        const pattern = email ? /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i : /^(?:[+]?86[ -]?)?1[3-9][0-9]{9}$/;
        if (typeof value !== "string" || !pattern.test(value)) continue;
        const link = card.querySelector("a");
        link.textContent = value;
        link.href = email ? "mailto:" + encodeURIComponent(value).replace("%40", "@") : "tel:" + value.replace(/[ -]/g, "");
      }
      card.hidden = false;
    }
    updateEmpty();
  }

  function addPolicy(container, row) {
    if (!container || !row?.enabled) return;
    const text = row.text?.trim();
    const href = linkUrl(row.href);
    if (!text && !href) return;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "policy-trigger";
    trigger.textContent = "隐私政策";
    trigger.setAttribute("aria-haspopup", "dialog");
    container.append(trigger);
    trigger.addEventListener("click", () => {
      const dialog = document.createElement("dialog");
      dialog.className = "policy-dialog";
      dialog.setAttribute("aria-label", row.title);
      const heading = document.createElement("h2");
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "关闭";
      close.onclick = () => dialog.close();
      heading.append(close, row.title);
      dialog.append(heading);
      if (text) {
        const body = document.createElement("p");
        body.textContent = text;
        dialog.append(body);
      }
      if (href) {
        const link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "查看完整隐私政策 ↗";
        dialog.append(link);
      }
      dialog.addEventListener("close", () => dialog.remove(), { once: true });
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  function applyFilings(entries) {
    const footer = document.querySelector(".footer-legal");
    if (!footer) return;
    const company = entries.get("contact:footer-company");
    const copyright = footer.querySelector("[data-footer-company]");
    if (company && copyright) {
      copyright.hidden = !company.enabled || !company.text?.trim();
      if (!copyright.hidden) copyright.querySelector("[data-company-name]").textContent = company.text.trim();
    }
    const filingLinks = {
      "footer-icp": "https://beian.miit.gov.cn/",
      "footer-police": "https://beian.mps.gov.cn/"
    };
    for (const key of ["footer-icp", "footer-police", "footer-address"]) {
      const row = entries.get("contact:" + key);
      const value = row?.text?.trim();
      if (!row?.enabled || !value) continue;
      const href = filingLinks[key];
      const item = document.createElement(href ? "a" : "span");
      if (href) item.href = href;
      item.textContent = key === "footer-address" ? "联系地址：" + value : value;
      footer.append(item);
    }
  }

  function showPreview(rows) {
    if (!preview) return;
    const [kind, key] = preview.split(":");
    const row = rows.find((item) => item.kind === kind && item.key === key);
    const notice = document.createElement("aside");
    notice.className = "cms-preview-note";
    notice.setAttribute("aria-label", "CMS 前台预览");
    const label = document.createElement("span");
    label.textContent = row && !row.enabled ? "CMS 预览 · 此配置已停用" : "CMS 预览 · 保存后自动刷新";
    const exit = document.createElement("a");
    const address = new URL(location.href);
    address.searchParams.delete("cmsPreview");
    exit.href = address.pathname + address.search + address.hash;
    exit.textContent = "退出预览";
    notice.append(label, exit);
    document.body.append(notice);
    if (!row) return;

    const selectorKey = CSS.escape(key);
    if (key.startsWith("home-app-") && kind === "image") {
      document.querySelector('[data-scene="' + CSS.escape(key.slice("home-app-".length)) + '"]')?.click();
    }
    const targets = {
      banner: "#home .hero-content",
      nav: '[data-cms-nav="' + selectorKey + '"]',
      image: '[data-cms-video="' + selectorKey + '"], [data-cms-image="' + selectorKey + '"], [data-cms-background="' + selectorKey + '"], [data-scene-panel="' + CSS.escape(key.slice("home-app-".length)) + '"] .da-frame',
      text: '[data-cms-copy="' + selectorKey + '"]',
      section: "#updates",
      contact: key.startsWith("footer-") || key === "website-privacy" ? ".footer-legal" : key.startsWith("app-") ? ".header-action.app-download-open" : key === "inquiry-privacy" ? "#privacy-policy" : key === "business-contact" ? "[data-business-contact]" : '[data-recruitment-contact="' + selectorKey + '"]'
    };
    const target = [...document.querySelectorAll(targets[kind])].find((item) => item.getClientRects().length);
    if (target) {
      target.classList.add("cms-preview-target");
      target.scrollIntoView({ block: "center" });
      if (kind === "contact" && key.startsWith("app-")) target.click();
    }
  }

  site.then((rows) => {
    const entries = new Map(rows.map((row) => [row.kind + ":" + row.key, row]));
    applyNavigation(rows.filter((row) => row.kind === "nav"));
    document.querySelectorAll("[data-cms-image]").forEach((node) => {
      applyImage(node, entries.get("image:" + node.dataset.cmsImage));
    });
    document.querySelectorAll("[data-cms-background]").forEach((node) => {
      applyImage(node, entries.get("image:" + node.dataset.cmsBackground), true);
    });
    document.querySelectorAll("[data-cms-copy]").forEach((node) => {
      const row = entries.get("text:" + node.dataset.cmsCopy);
      if (row?.enabled === false) {
        node.hidden = true;
        return;
      }
      const value = row?.[node.dataset.cmsField];
      if (value && node.textContent.trim().replace(/\s+/g, " ") !== value) node.textContent = value;
    });
    applyBanners(rows.filter((row) => row.kind === "banner"));
    const recommended = applyHomeNews(entries.get("section:home-updates"));
    applyBusinessContact(entries.get("contact:business-contact"));
    applyRecruitmentContacts(entries);
    applyFilings(entries);
    addPolicy(document.querySelector(".footer-legal"), entries.get("contact:website-privacy"));
    if (preview === "section:home-updates") recommended.then(() => showPreview(rows));
    else showPreview(rows);
  });
})();
