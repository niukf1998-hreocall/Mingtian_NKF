(() => {
  const video = document.querySelector('[data-cms-video="about-intro"]');
  if (!video) return;
  const figure = video.closest('figure');
  const portal = window.MingtianPortal;
  const basePoster = video.getAttribute('poster');
  const fallback = video.getAttribute('src');
  const allowed = /^\/(assets\/about\/intro-video|videos\/about-[0-9a-f-]{36})\.mp4$/;
  let poster = '';

  function show(url) {
    if (video.getAttribute('src') !== url) video.src = url;
    if (poster || url === fallback) video.poster = poster || basePoster;
    else video.removeAttribute('poster');
    video.preload = !poster && url !== fallback ? 'metadata' : 'none';
  }

  async function refresh() {
    if (figure.hidden) return;
    try {
      const { url } = await portal.request('/about-video', { signal: AbortSignal.timeout?.(8000) });
      if (allowed.test(url)) show(url);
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
    const configuredPoster = portal.imageUrl(slot?.imageUrl);
    if (configuredPoster !== '/assets/generated/sorting.webp') poster = configuredPoster;
    show(fallback);
    refresh();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === 'mingtian:about-video-changed') refresh();
  });
})();
