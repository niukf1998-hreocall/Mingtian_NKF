/* 官网智能伙伴使用同源问答接口。 */
(() => {
  const api = window.MingtianPortal;
  if (!api) return;
  const mascot = (className) => {
    const image = document.createElement('img');
    image.className = className;
    image.alt = '';
    image.src = '/assets/companion/gesture.webp';
    return image;
  };
  const launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'companion-launch';
  launch.setAttribute('aria-label', '智能伙伴');
  launch.setAttribute('aria-haspopup', 'dialog');
  launch.setAttribute('aria-controls', 'companion-dialog');
  launch.setAttribute('aria-expanded', 'false');
  launch.append(mascot('companion-launch-image'));
  const controls = document.createElement('div');
  controls.className = 'companion-controls';
  controls.append(launch);
  document.body.append(controls);

  api.site.then((rows) => {
    const policy = rows.find((row) => row.kind === 'contact' && row.key === 'companion-privacy');
    api.addPolicy(greeting.querySelector('p'), policy);
    if (new URLSearchParams(location.search).get('cmsPreview') === 'contact:companion-privacy') launch.click();
    const setting = rows.find((row) => row.kind === 'contact' && row.key === 'wechat-official-qr');
    const url = setting?.enabled ? api.imageUrl(setting.imageUrl) : '';
    if (!url) return;
    const qr = document.createElement('figure');
    qr.className = 'companion-wechat';
    const image = document.createElement('img');
    image.width = image.height = 96;
    image.alt = '鸣添科技微信公众号二维码';
    image.addEventListener('error', () => qr.remove(), { once: true });
    image.src = url;
    const caption = document.createElement('figcaption');
    caption.textContent = '微信公众号';
    qr.append(image, caption);
    controls.prepend(qr);
  });

  const dialog = document.createElement('dialog');
  dialog.id = 'companion-dialog';
  dialog.className = 'companion-dialog';
  dialog.setAttribute('aria-labelledby', 'companion-title');
  dialog.innerHTML = `
    <div class="companion-shell">
      <header class="companion-head">
        <img class="companion-brand" src="/assets/logo/logo-horizontal-light-web.webp" alt="鸣添科技">
        <button type="button" class="companion-close" aria-label="关闭智能伙伴">×</button>
      </header>
      <div class="companion-greeting">
        <div>
          <h2 id="companion-title">你好，我是鸣鸣</h2>
          <p>可咨询鸣添服务、合作和蛋鸡行业。请勿输入联系方式、证件号等个人信息。</p>
        </div>
      </div>
      <div class="companion-conversation">
        <div class="companion-suggestions" role="group" aria-label="常见问题"></div>
        <div class="companion-log" role="log" aria-label="问答记录" aria-live="polite"></div>
      </div>
      <form class="companion-form">
        <input type="text" name="question" aria-label="输入问题" placeholder="例如 怎么联系鸣添合作？"
          maxlength="160" required autocomplete="off">
        <button type="submit">发送</button>
      </form>
    </div>`;
  document.body.append(dialog);

  const greeting = dialog.querySelector('.companion-greeting');
  greeting.prepend(mascot('companion-avatar'));
  const form = dialog.querySelector('form');
  const input = form.elements.question;
  const send = form.querySelector('button');
  const log = dialog.querySelector('.companion-log');
  const suggestions = dialog.querySelector('.companion-suggestions');
  const history = [];
  let pending = false;
  let suggestionRequest = 0;

  async function loadSuggestions() {
    const sequence = ++suggestionRequest;
    try {
      const result = await api.request('/companion', { signal: AbortSignal.timeout?.(7000) });
      if (sequence !== suggestionRequest) return;
      suggestions.replaceChildren(...result.suggestions.map((question) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = question;
        button.addEventListener('click', () => ask(question));
        return button;
      }));
    } catch {
      if (sequence === suggestionRequest) suggestions.replaceChildren();
    }
  }

  function appendMessage(text, user = false) {
    const message = document.createElement('p');
    message.className = user ? 'companion-message from-user' : 'companion-message';
    message.textContent = text;
    log.append(message);
    const conversation = log.parentElement;
    conversation.scrollTop = conversation.scrollHeight;
    return message;
  }

  async function ask(question) {
    if (!question || pending) return;
    pending = true;
    send.disabled = true;
    send.textContent = '回答中';
    input.value = '';
    appendMessage(question, true);
    const message = appendMessage('正在查找相关答案…');
    try {
      const answer = await api.request('/companion/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, history }),
        signal: AbortSignal.timeout?.(16000)
      });
      message.textContent = answer.answer;
      history.push({ question: question.slice(0, 160), answer: answer.answer.slice(0, 500) });
      if (history.length > 2) history.shift();
      if (!answer.matched) {
        const link = document.createElement('a');
        link.href = "/contact.html#cooperate";
        link.textContent = '联系我们 →';
        message.append(link);
      }
    } catch (error) {
      message.textContent = error.status === 400 ? error.message : '暂时无法查询，请稍后再试。';
    } finally {
      pending = false;
      send.disabled = false;
      send.textContent = '发送';
      log.parentElement.scrollTop = log.parentElement.scrollHeight;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    ask(input.value.trim());
  });
  launch.addEventListener('click', () => {
    if (dialog.open) return;
    dialog.showModal();
    launch.setAttribute('aria-expanded', 'true');
    dialog.querySelector('.companion-close').focus({ preventScroll: true });
    loadSuggestions();
  });
  dialog.querySelector('.companion-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    launch.setAttribute('aria-expanded', 'false');
    launch.focus({ preventScroll: true });
  });
})();
