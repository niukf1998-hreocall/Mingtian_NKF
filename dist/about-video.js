(() => {
  const video = document.querySelector('[data-cms-video="about-intro"]');
  if (!video) return;
  const figure = video.closest('figure');
  const portal = window.MingtianPortal;
  const basePoster = '/assets/about/intro-video-poster.webp';
  const fallback = video.getAttribute('src');
  const allowed = /^\/(assets\/about\/intro-video|videos\/about-[0-9a-f-]{36})\.mp4$/;

  async function refresh() {
    if (figure.hidden) return;
    try {
      const { url } = await portal.request('/about-video', { signal: AbortSignal.timeout?.(8000) });
      if (allowed.test(url) && video.getAttribute('src') !== url) {
        video.src = url;
        if (url !== fallback && video.poster.endsWith(basePoster)) {
          video.removeAttribute('poster');
          video.preload = 'metadata';
        }
        else if (url === fallback && !video.poster) video.poster = basePoster;
      }
    } catch {
      // The bundled video remains available if the configuration endpoint is unavailable.
    }
  }

  portal.site.then((rows) => {
    const slot = rows.find((row) => row.kind === 'image' && row.key === 'about-intro');
    figure.hidden = slot?.enabled === false;
    if (figure.hidden) {
      video.removeAttribute('src');
      video.load();
      return;
    }
    const poster = portal.imageUrl(slot?.imageUrl);
    if (poster && poster !== '/assets/generated/sorting.webp') video.poster = poster;
    refresh();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === 'mingtian:about-video-changed') refresh();
  });
})();
