**何时读我**：将个人博客文章分发至微信公众号或知乎专栏、调整多平台排版样式或接入微信草稿箱 API 时读。
**单一事实来源**：文章源文只认 `content/posts/`；站点原文链接只认 `hugo.toml` 的 `baseURL`；转换实现只认 `scripts/publish/`。
**维护边界**：本页只写多平台编译与分发用法；博客内容硬约束见 `scripts/verify-content.ts`，工作流地图见 [CI / CD 工作流地图](CI.md)。

# 多平台图文联动（微信公众号 & 知乎专栏）

本仓库以 `content/posts/` 作为唯一内容源（SSOT），通过零外部依赖的 `scripts/publish/` 管线将同一篇 Markdown 编译为不同平台的成品产物，避免多平台反复手动排版。

## 快速上手

```bash
# 1. 编译 content/posts/ 下所有非草稿文章（或指定单篇路径）
pnpm run publish:build
pnpm run publish:build -- content/posts/my-post.md
```

构建产物输出至 `dist/publish/`（不入库）：

- `dist/publish/index.html`：本地多平台发布工作台总入口
- `dist/publish/<slug>/wechat.html`：微信公众号内联样式 HTML（外链已转文末「参考链接」脚注、LaTeX 公式转为微信安全排版 HTML、图片路径补全为线上绝对 URL）
- `dist/publish/<slug>/zhihu.md`：知乎专栏专用 Markdown（Hextra 短代码已降级、块级 `$$` 公式已展开为标准三行块、图片已补全绝对 URL）
- `dist/publish/<slug>/preview.html`：单篇双栏预览页，支持 **一键复制微信富文本**、**一键复制知乎 Markdown** 与 **下载 `zhihu.md`**

## 发布到微信公众号

### 方式 A：本地预览台一键复制（零权限要求，个人订阅号可用）

打开 `dist/publish/<slug>/preview.html`，点击 **「一键复制微信富文本」**，直接粘贴到微信公众平台编辑器即可保留全部内联样式、代码块、脚注与出处卡片。

### 方式 B：微信公众号草稿箱 API（仅推草稿箱，绝不自动群发）

若账号具备草稿箱 API 权限（并已配置 IP 白名单或代理网关），可直接推送草稿：

```bash
# 先做本地 dry-run 校验负载
pnpm run publish:wechat -- content/posts/my-post.md --dry-run

# 配置环境变量后推送至公众号草稿箱
export WECHAT_APP_ID="..."
export WECHAT_APP_SECRET="..."
export WECHAT_THUMB_MEDIA_ID="..."      # 可选：封面图永久素材 media_id
export WECHAT_API_BASE="https://api.weixin.qq.com"  # 可选：固定 IP 代理地址
pnpm run publish:wechat -- content/posts/my-post.md
```

## 发布到知乎专栏

1. 打开 `dist/publish/<slug>/preview.html`，点击 **「下载 zhihu.md（知乎导入）」**（或直接取 `dist/publish/<slug>/zhihu.md`）。
2. 在知乎专栏写作页点击工具栏 **「导入文档」** 上传该文件；知乎会自动将 `$$` 块识别为原生公式节点并转存文中绝对 URL 图片。

## 可选 Front Matter 字段

在文章 TOML Front Matter 中可按需声明：

```toml
channels = ["wechat", "zhihu"]
canonical_note = true
```

不填时默认启用 `["wechat", "zhihu"]` 且文末自动附带个人博客原文链接声明。
