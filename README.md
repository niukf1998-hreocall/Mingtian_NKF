# 鸣添科技官网

静态官网，没有前端框架，也没有构建步骤。`dist` 是当前实际运行和发布的网站目录，改这里的页面会直接出现在预览里。

## 本地预览

在项目根目录执行：

```powershell
npx --yes serve dist -l 8765
```

浏览器打开 http://127.0.0.1:8765 。

## 目录与文件职责

```text
dist/
  index.html              首页
  solutions.html          产品与解决方案
  ecosystem.html          产业生态
  about.html              企业简介
  news.html               公司动态
  join.html               加入我们
  contact.html            联系我们
  style.css               全站基础样式，每个页面第一个加载
  additions.css           布局修正和后加模块，必须排在 style.css 之后
  coverage-map.css        首页产业规模地图样式，只在首页加载
  site.js                 全站交互：导航阴影、移动菜单、入场动画、页脚年份
  coverage-data.js        首页地图的省级预览数据
  coverage-map.js         首页地图绘制和弹层，只在首页加载
  assets/                 图片与省级边界数据
.prettierrc.json          统一代码格式
.prettierignore           不格式化的文件
.editorconfig             编辑器缩进与换行
```

`assets/generated/china-provinces.js` 是地图边界数据，来源为 DataV.GeoAtlas。不要手改，也不要格式化。

七个页面各自复制了页头和页脚。桌面导航有六个栏目，移动菜单多一个「联系我们」。改导航或页脚时，七个 HTML 要一起改。

样式覆盖顺序是 `style.css`、`additions.css`、首页再加 `coverage-map.css`。同名选择器以后加载的文件为准。

## 代码格式

```powershell
npm install
npm run format
```

检查是否已格式化：

```powershell
npm run format:check
```

格式化只调整排版，不改文案、链接和交互。`china-provinces.js`、依赖目录和 `.openai` 不参与格式化。

## 部署

发布内容就是 `dist` 目录里的静态文件。托管配置在 `.openai/hosting.json`，其中的静态目录指向 `dist`。该配置不进入 Git，本次也不修改。

## 后续结构建议

下面的调整还没有做，需要确认后再动。

1. 页头和页脚抽成两份公共片段，用一个不引入 Vue、React 的静态拼装脚本生成七个页面。生成结果仍输出到 `dist`。
2. 确认公共片段方案之后，再把 `style.css` 按导航、首页、内页拆开。拆开前必须保持现在的加载顺序，否则后写的修正会被盖掉。
3. 产品页里的内联样式改成类名。当前内联样式先留着，避免这次调整影响版式。
4. `style.css` 里有一批早期首页服务环和空状态类名，现有页面已经不再使用。确认没有回退需求后再删除。
5. `assets` 里有一批页面未引用的图片。确认素材用途后再决定是否归档，不要直接删除。
6. 首页「AI 养殖大脑」和「智能数字蛋仓」目前由 `additions.css` 末尾的规则临时隐藏。模块源码还在，去掉该规则即可恢复。

## 内容管理后台

- [静态页面可配置项与数据模型清单](docs/静态页面可配置项与数据模型清单.md)
- [CMS 运行与联调指南](docs/CMS运行与联调.md)

使用 JDK 21 执行 `./scripts/start.sh`，启动门户、管理后台和 SQLite。原文档中的静态预览仅用于查看原页面与静态兜底内容。
