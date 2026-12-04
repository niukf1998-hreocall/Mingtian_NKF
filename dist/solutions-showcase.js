(function () {
  var root = document.querySelector('.sp-showcase');
  if (!root) return;

  var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
  var panels = Array.prototype.slice.call(root.querySelectorAll('[role="tabpanel"]'));
  var current = root.querySelector('[data-current]');
  var aliases = {
    hardware: 0,
    farming: 1,
    warehouse: 2,
    distribution: 3,
    operation: 3,
    trade: 3,
  };
  var index = 0;

  function show(next, options) {
    index = (next + panels.length) % panels.length;
    tabs.forEach(function (tab, i) {
      var on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
    panels.forEach(function (panel, i) {
      var on = i === index;
      panel.classList.toggle('is-active', on);
      if (on) panel.removeAttribute('inert');
      else panel.setAttribute('inert', '');
      panel.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    if (current) current.textContent = String(index + 1).padStart(2, '0');
    if (options && options.focusTab) tabs[index].focus();
    if (options && options.scrollTab) {
      tabs[index].scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () {
      show(i, { scrollTab: true });
    });
  });

  root.querySelector('[data-dir="-1"]').addEventListener('click', function () {
    show(index - 1, { scrollTab: true });
  });
  root.querySelector('[data-dir="1"]').addEventListener('click', function () {
    show(index + 1, { scrollTab: true });
  });

  root.addEventListener('keydown', function (event) {
    if (!event.target.matches('[role="tab"]')) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      show(index + 1, { focusTab: true, scrollTab: true });
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      show(index - 1, { focusTab: true, scrollTab: true });
    }
  });

  var hash = decodeURIComponent(location.hash.replace('#', ''));
  if (Object.prototype.hasOwnProperty.call(aliases, hash)) {
    show(aliases[hash]);
    var stage = document.getElementById('showcase');
    if (stage) stage.scrollIntoView({ behavior: 'instant', block: 'start' });
  } else {
    show(0);
  }
})();
