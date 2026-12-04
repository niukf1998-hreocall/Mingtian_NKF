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
  var disclosure = document.getElementById("privacy-policy");
  var inquiryEnabled = false;
  var api = window.MingtianPortal;

  function markField(input, invalid) {
    if (input) input.setAttribute("aria-invalid", invalid ? "true" : "false");
  }

  if (form && submitBtn) {
    api.request("/inquiries/settings").then(function (settings) {
      inquiryEnabled = settings.enabled === true;
      submitBtn.disabled = !inquiryEnabled;
      if (!inquiryEnabled) return;
      if (statusEl) statusEl.textContent = "";
      if (disclosure) {
        disclosure.textContent = "您提交的姓名、手机号码、地区及合作需求仅用于处理此次合作意向，授权人员可查看。";
        api.site.then(function (rows) {
          var row = rows.find(function (item) {
            return item.kind === "contact" && item.key === "inquiry-privacy" && item.enabled;
          });
          if (row && row.text) disclosure.textContent = row.text;
          var href = row && api.linkUrl(row.href);
          if (href) {
            var link = document.createElement("a");
            link.href = href;
            link.textContent = "查看完整隐私政策";
            disclosure.append(" ", link);
          }
        });
      }
    }).catch(function () {
      if (statusEl) statusEl.textContent = "暂时无法确认提交服务是否可用，请稍后刷新页面。";
    });
  }

  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!inquiryEnabled) {
        if (statusEl) statusEl.textContent = "合作意向提交尚未开放，当前页面不会收集或保存您填写的信息。";
        return;
      }
      if (successBanner) successBanner.hidden = true;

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
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      submitBtn.disabled = true;
      submitLabel.textContent = "提交中...";
      if (statusEl) statusEl.textContent = "";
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
      api.request("/inquiries", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (result) {
          var successText = document.getElementById("inquiry-success-text");
          if (successText) {
            successText.textContent = result && result.id
              ? "感谢您的关注，合作意向已提交，编号 " + result.id + "。我们将安排相关业务人员与您联系。"
              : "感谢您的关注，您的合作意向已提交，我们将安排相关业务人员与您联系。";
          }
          successBanner.hidden = false;
          successBanner.focus();
          form.reset();
          fillSelect(cityEl, "请选择城市", []);
          fillSelect(districtEl, "请选择区县", []);
          cityEl.disabled = true;
          districtEl.disabled = true;
        })
        .catch(function (error) {
          if (!statusEl) return;
          statusEl.textContent = error.status === 400 || error.status === 429
            ? error.message
            : "提交没有成功，填写内容已保留，请稍后重试。";
        })
        .then(function () {
          submitBtn.disabled = false;
          submitLabel.textContent = "提交合作意向";
        });
    });
  }

  if (resetBtn && form) {
    resetBtn.addEventListener("click", function () {
      form.reset();
      if (cityEl) {
        fillSelect(cityEl, "请选择城市", []);
        cityEl.disabled = true;
      }
      if (districtEl) {
        fillSelect(districtEl, "请选择区县", []);
        districtEl.disabled = true;
      }
      ["error-contact-name", "error-contact-phone", "error-region", "error-intent", "error-privacy-agree"].forEach(
        function (id) {
          showError(id, false);
        }
      );
      if (successBanner) successBanner.hidden = true;
    });
  }
})();
