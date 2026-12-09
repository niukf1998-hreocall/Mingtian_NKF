(() => {
  let dialog;
  let title;
  let message;
  let reference;
  let trigger;
  window.showFormReceipt = (heading, copy, id, submitButton) => {
    trigger = submitButton;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'form-receipt';
      dialog.setAttribute('aria-labelledby', 'form-receipt-title');
      dialog.setAttribute('aria-describedby', 'form-receipt-copy');
      title = document.createElement('h2');
      title.id = 'form-receipt-title';
      message = document.createElement('p');
      message.id = 'form-receipt-copy';
      reference = document.createElement('p');
      reference.className = 'form-receipt-number';
      const button = document.createElement('button');
      button.className = 'btn btn--primary';
      button.type = 'button';
      button.textContent = '知道了';
      button.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => trigger?.focus({ preventScroll: true }));
      dialog.append(title, message, reference, button);
      document.body.append(dialog);
    }
    title.textContent = heading;
    message.textContent = copy;
    reference.textContent = '受理编号 ' + id;
    dialog.showModal();
  };
})();
