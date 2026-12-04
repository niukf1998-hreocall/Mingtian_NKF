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
      if (url) return url.pathname + url.search + url.hash;
    }
    if (!/^https:\/\//i.test(value)) return "";
    try {
      const url = new URL(value);
      return url.hostname && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  const site = request("/site")
    .then((rows) => Array.isArray(rows) ? rows : [])
    .catch(() => []);
  window.MingtianPortal = { request, imageUrl, linkUrl, site };

  function applyNavigation(rows) {
    if (!rows.length) return;
    const settings = new Map(rows.map((row) => [row.key, row]));
    const fallbackOrder = ["index", "solutions", "ecosystem", "about", "news", "join"];
    document.querySelectorAll(".desktop-nav, .mobile-panel").forEach((nav) => {
      const links = new Map();
      nav.querySelectorAll("a").forEach((anchor) => {
        const key = anchor.getAttribute("href").replace(/\.html$/, "");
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
      const before = nav.querySelector(".app-download-open");
      for (const [key, anchor] of ordered) {
        const row = settings.get(key);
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
      document.querySelectorAll('.site-header a[href="contact.html"]').forEach((anchor) => {
        anchor.hidden = !contact.enabled;
        if (contact.title) anchor.textContent = contact.title;
        if (linkUrl(contact.href)) anchor.href = linkUrl(contact.href);
      });
    }
  }

  function applyImage(node, row, background = false) {
    const version = String((Number(node.dataset.cmsImageVersion) || 0) + 1);
    node.dataset.cmsImageVersion = version;
    const url = row?.enabled && imageUrl(row.imageUrl);
    if (!url) {
      if (background) node.style.removeProperty("background-image");
      return;
    }
    const current = background
      ? getComputedStyle(node).backgroundImage
      : node.getAttribute("src");
    if (!background && localUrl(current)?.pathname === localUrl(url)?.pathname) {
      if (row.imageAlt && node.alt !== row.imageAlt) node.alt = row.imageAlt;
      return;
    }
    if (background && current === `url("${new URL(url, location.origin).href}")`) return;

    const image = new Image();
    image.onload = () => {
      if (node.dataset.cmsImageVersion !== version) return;
      if (background) {
        node.style.backgroundImage = `url("${url}")`;
      } else {
        node.src = url;
        node.alt = row.imageAlt || node.alt;
      }
    };
    if (background) node.style.removeProperty("background-image");
    image.src = url;
  }

  function applyBanners(rows) {
    const hero = document.getElementById("home");
    const active = rows.filter((row) => row.enabled);
    if (!hero || !active.length) return;
    const heading = hero.querySelector("h1");
    const lead = hero.querySelector(".lead");
    const button = hero.querySelector(".hero-actions .btn--primary");
    const title = heading.textContent;
    const accent = heading.querySelector(".blue");
    const fallbackLead = lead.textContent.trim();
    const fallbackButton = button.textContent;
    const fallbackHref = button.getAttribute("href");
    let index = 0;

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
      applyImage(hero, row, true);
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
        link.href = "news-detail.html?" + new URLSearchParams({ slug: story.slug });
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
      const value = row?.enabled && row[node.dataset.cmsField];
      if (value && node.textContent.trim().replace(/\s+/g, " ") !== value) node.textContent = value;
    });
    applyBanners(rows.filter((row) => row.kind === "banner"));
    applyHomeNews(entries.get("section:home-updates"));
    applyBusinessContact(entries.get("contact:business-contact"));
  });
})();
