// 鸣添 APP 下载配置。审核通过后只改这里，不必改页面。
// enabled 为 true 且填写了 url 或 qr 后，弹窗才会显示对应下载地址或二维码。
// 地址和二维码都留空，避免在未开放时出现无效链接。
const mingtianAppDownload = {
  ios: { enabled: false, url: '', qr: '' },
  android: { enabled: false, url: '', qr: '' }
};
