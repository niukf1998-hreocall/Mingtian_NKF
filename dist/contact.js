(function () {
  var regionData;

  var provinceEl = document.getElementById("region-province");
  var cityEl = document.getElementById("region-city");
  var districtEl = document.getElementById("region-district");

  function fillSelect(select, placeholder, values) {
    select.innerHTML = "";
    var first = document.createElement("option");
    first.value = "";
    first.textContent = placeholder;
    select.appendChild(first);
    values.forEach(function (value) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    });
  }

  if (provinceEl && cityEl && districtEl) {
    provinceEl.addEventListener("change", function () {
      var cities = regionData[provinceEl.value];
      fillSelect(cityEl, "请选择城市", cities ? Object.keys(cities) : []);
      fillSelect(districtEl, "请选择区县", []);
      cityEl.disabled = !cities;
      districtEl.disabled = true;
    });

    cityEl.addEventListener("change", function () {
      var districts = regionData[provinceEl.value] && regionData[provinceEl.value][cityEl.value];
      fillSelect(districtEl, "请选择区县", districts || []);
      districtEl.disabled = !districts;
    });
  }

  var form = document.getElementById("inquiry-form");
  var nameInput = document.getElementById("contact-name");
  var phoneInput = document.getElementById("contact-phone");
  var privacy = document.getElementById("privacy-agree");
  var submitBtn = document.getElementById("inquiry-submit-btn");
  var submitLabel = document.getElementById("inquiry-submit-label");

  function showError(id, visible) {
    var el = document.getElementById(id);
    if (el) el.hidden = !visible;
  }

  if (phoneInput) {
    phoneInput.addEventListener("input", function () {
      phoneInput.value = phoneInput.value.replace(/\D/g, "").slice(0, 11);
    });
  }

  var statusEl = document.getElementById("inquiry-status");
  var settingsRetry = document.getElementById("inquiry-settings-retry");
  var disclosure = document.getElementById("privacy-policy");
  var inquiryEnabled = false;
  var submitting = false;
  var api = window.MingtianPortal;
  var closedMessage = "合作意向提交尚未开放，当前页面不会收集或保存您填写的信息。";

  function markField(input, invalid) {
    input.setAttribute("aria-invalid", String(invalid));
  }

  function setStatus(message, isError) {
    statusEl.textContent = message;
    statusEl.classList.toggle("ct-status--error", Boolean(isError));
  }

  async function request(path, options, timeoutMs) {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, timeoutMs);
    try {
      return await api.request(path, Object.assign({}, options, { signal: controller.signal }));
    } finally {
      clearTimeout(timeout);
    }
  }

  function showPrivacyPolicy(emailNotifications) {
    const fallback = "您提交的姓名、手机号码、地区及合作需求仅用于处理此次合作意向，授权人员可查看。";
    api.site.then(function (rows) {
      var row = rows.find(function (item) {
        return item.kind === "contact" && item.key === "inquiry-privacy" && item.enabled;
      });
      disclosure.textContent = row?.text || fallback;
      if (emailNotifications) disclosure.append(" 提交信息会通过邮件发送给授权的业务人员。");
      var href = api.linkUrl(row?.href);
      if (href) {
        var link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "查看完整隐私政策";
        disclosure.append(" ", link);
      }
    });
  }

  showPrivacyPolicy(false);

  async function loadSettings() {
    settingsRetry.hidden = true;
    submitBtn.disabled = true;
    setStatus("正在检查合作意向提交服务…");
    try {
      var settings = await request("/inquiries/settings", {}, 8000);
      if (typeof settings?.enabled !== "boolean") throw new Error("Invalid inquiry settings");
      inquiryEnabled = settings.enabled;
      if (inquiryEnabled) {
        if (!regionData) {
          var response = await fetch("/assets/contact/areas.json?v=vant220", { signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw new Error("Unavailable region directory");
          regionData = await response.json();
          fillSelect(provinceEl, "请选择省份", Object.keys(regionData));
        }
        showPrivacyPolicy(settings.emailNotifications === true);
        setStatus("");
      } else {
        setStatus(closedMessage);
      }
    } catch (error) {
      inquiryEnabled = false;
      setStatus("暂时无法连接合作意向提交服务，请重新连接。", true);
      settingsRetry.hidden = false;
    } finally {
      submitBtn.disabled = !inquiryEnabled;
    }
  }

  function resetForm() {
    form.reset();
    fillSelect(cityEl, "请选择城市", []);
    fillSelect(districtEl, "请选择区县", []);
    cityEl.disabled = true;
    districtEl.disabled = true;
    [nameInput, phoneInput, provinceEl].forEach(function (input) {
      markField(input, false);
    });
    ["error-contact-name", "error-contact-phone", "error-region", "error-intent", "error-privacy-agree"].forEach(
      function (id) { showError(id, false); }
    );
  }

  async function submitInquiry(event) {
    event.preventDefault();
    if (submitting || !inquiryEnabled) return;

    setStatus("");
    var nameValid = nameInput.value.trim().length > 0;
    var phoneValid = /^1[3-9]\d{9}$/.test(phoneInput.value.trim());
    var regionValid = Boolean(provinceEl.value && cityEl.value && districtEl.value);
    var intentInput = form.querySelector('input[name="cooperationIntent"]:checked');
    var intentValid = Boolean(intentInput);
    var privacyValid = privacy.checked;

    showError("error-contact-name", !nameValid);
    showError("error-contact-phone", !phoneValid);
    showError("error-region", !regionValid);
    showError("error-intent", !intentValid);
    showError("error-privacy-agree", !privacyValid);
    markField(nameInput, !nameValid);
    markField(phoneInput, !phoneValid);
    markField(provinceEl, !regionValid);

    if (!nameValid || !phoneValid || !regionValid || !intentValid || !privacyValid) {
      var firstInvalid = !nameValid ? nameInput : !phoneValid ? phoneInput : !regionValid ? provinceEl : !intentValid ? form.querySelector('input[name="cooperationIntent"]') : privacy;
      firstInvalid.focus();
      return;
    }

    var payload = {
      contactName: nameInput.value.trim(),
      contactPhone: phoneInput.value.trim(),
      province: provinceEl.value,
      city: cityEl.value,
      district: districtEl.value,
      cooperationIntent: intentInput.value,
      companyName: document.getElementById("company-name").value.trim(),
      inquiryMessage: document.getElementById("inquiry-message").value.trim(),
      privacyAgree: true,
    };
    submitting = true;
    form.setAttribute("aria-busy", "true");
    submitBtn.disabled = true;
    submitLabel.textContent = "提交中…";
    try {
      var result = await request("/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }, 12000);
      if (typeof result?.id !== "string" || !result.id) throw new Error("Missing inquiry receipt");
      var reference = result.reference || result.id;
      resetForm();
      setStatus("合作意向已提交，编号 " + reference + "。");
      window.showFormReceipt("合作意向已提交", "我们将安排相关业务人员与您联系。", reference, submitBtn);
    } catch (error) {
      if (error.status === 403) {
        inquiryEnabled = false;
        setStatus(closedMessage + " 已填写的内容仍保留在本页。", true);
      } else if (error.status === 400 || error.status === 429) {
        setStatus(error.message, true);
      } else {
        setStatus(error.name === "AbortError"
          ? "等待响应超时，暂时无法确认是否已提交。填写内容已保留，请稍后核实或重试。"
          : "暂时无法确认提交结果，填写内容已保留。请稍后核实或重试。", true);
      }
    } finally {
      submitting = false;
      form.setAttribute("aria-busy", "false");
      submitBtn.disabled = !inquiryEnabled;
      submitLabel.textContent = "提交合作意向";
    }
  }

  if (form && submitBtn) {
    settingsRetry.addEventListener("click", loadSettings);
    form.addEventListener("submit", submitInquiry);
    loadSettings();
  }
})();
