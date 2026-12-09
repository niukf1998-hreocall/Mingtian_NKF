(function () {
  var regionData = {
    浙江省: {
      杭州市: ["上城区", "拱墅区", "西湖区", "滨江区", "萧山区", "余杭区"],
      宁波市: ["海曙区", "鄞州区", "北仑区", "慈溪市"],
      嘉兴市: ["南湖区", "秀洲区", "桐乡市"],
    },
    河南省: {
      洛阳市: ["涧西区", "西工区", "老城区", "洛龙区", "伊川县", "孟津区"],
      郑州市: ["金水区", "中原区", "郑东新区", "中牟县"],
      南阳市: ["卧龙区", "宛城区", "邓州市"],
    },
    山东省: {
      济南市: ["历下区", "市中区", "历城区", "章丘区"],
      潍坊市: ["奎文区", "寿光市", "诸城市"],
      临沂市: ["兰山区", "沂水县", "费县"],
    },
    江苏省: {
      南京市: ["玄武区", "鼓楼区", "江宁区"],
      苏州市: ["姑苏区", "吴中区", "昆山市"],
      盐城市: ["亭湖区", "东台市", "大丰区"],
    },
    河北省: {
      石家庄市: ["长安区", "裕华区", "正定县"],
      邯郸市: ["丛台区", "馆陶县", "大名县"],
    },
    湖北省: {
      武汉市: ["武昌区", "江汉区", "黄陂区"],
      荆门市: ["东宝区", "京山市"],
    },
    北京市: {
      北京市: ["朝阳区", "海淀区", "大兴区", "平谷区"],
    },
    上海市: {
      上海市: ["浦东新区", "徐汇区", "嘉定区", "崇明区"],
    },
  };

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
    fillSelect(provinceEl, "请选择省份", Object.keys(regionData));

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
  var successBanner = document.getElementById("inquiry-success");
  var resetBtn = document.getElementById("inquiry-reset-btn");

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
    disclosure.textContent = "您提交的姓名、手机号码、地区及合作需求仅用于处理此次合作意向，授权人员可查看。";
    api.site.then(function (rows) {
      var row = rows.find(function (item) {
        return item.kind === "contact" && item.key === "inquiry-privacy" && item.enabled;
      });
      if (row?.text) disclosure.textContent = row.text;
      if (emailNotifications) disclosure.append(" 提交信息会通过邮件发送给授权的业务人员。");
      var href = api.linkUrl(row?.href);
      if (href) {
        var link = document.createElement("a");
        link.href = href;
        link.textContent = "查看完整隐私政策";
        disclosure.append(" ", link);
      }
    });
  }

  async function loadSettings() {
    settingsRetry.hidden = true;
    submitBtn.disabled = true;
    setStatus("正在检查合作意向提交服务…");
    try {
      var settings = await request("/inquiries/settings", {}, 8000);
      if (typeof settings?.enabled !== "boolean") throw new Error("Invalid inquiry settings");
      inquiryEnabled = settings.enabled;
      if (inquiryEnabled) {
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

    successBanner.hidden = true;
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
      document.getElementById("inquiry-success-text").textContent =
        "合作意向已提交，编号 " + result.id + "。我们将安排相关业务人员与您联系。";
      resetForm();
      successBanner.hidden = false;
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
      if (!successBanner.hidden) successBanner.focus();
    }
  }

  if (form && submitBtn) {
    settingsRetry.addEventListener("click", loadSettings);
    form.addEventListener("submit", submitInquiry);
    resetBtn.addEventListener("click", function () {
      resetForm();
      successBanner.hidden = true;
      nameInput.focus();
    });
    loadSettings();
  }
})();
