# Chrome Extension Setup Guide

## ✅ 项目已成功改造为 Chrome 插件

## Project Structure for Chrome Extension

```
├── public/
│   ├── manifest.json          # Chrome 插件配置文件 (Manifest V3)
│   └── icon-128.png           # 插件图标占位符 (需替换为实际图片)
├── src/                       # Vue3 源代码
├── index.html                 # 插件弹窗入口页面
├── vite.config.ts             # Vite 构建配置（已优化）
└── package.json               # 项目依赖和脚本（已更新）
```

## Build & Install

### 1. 安装依赖
```bash
pnpm install
```

### 2. 构建项目
```bash
pnpm build        # 生产构建（包含类型检查）
# 或使用
pnpm build-only   # 仅构建，跳过类型检查
```

**构建完成后，dist/目录结构如下：**
```
dist/
├── index.html                 # 弹窗页面（使用相对路径引用资源）
├── manifest.json              # Chrome 插件配置
├── favicon.ico                # 网页图标
├── icon-128.png               # 插件图标
└── assets/
    └── main.[hash].js         # Vue3 应用打包文件
```

### 3. 加载到 Chrome

1. 打开 Chrome 浏览器
2. 访问 `chrome://extensions/`
3. 右上角开启 **"开发者模式"**
4. 点击 **"加载已解压的扩展程序"**
5. **选择整个项目文件夹**（不是 dist 目录）

### 4. 配置权限（可选）

如果需要在插件中使用某些功能，在 `public/manifest.json` 中添加权限：

```json
{
  "permissions": [
    "activeTab",        // 访问当前活动标签页
    "storage",          // 存储用户数据
    "scripting",        // 注入脚本到网页
    "tabs"              // 管理标签页
  ]
}
```

## Configuration Files

### manifest.json (Chrome Manifest V3)
- **manifest_version**: 3 - Chrome 插件最新标准
- **name**: 插件名称（FunScript Flow）
- **version**: 1.0.0 - 版本号格式（主。次。修订）
- **action.default_popup**: "index.html" - 点击图标时显示的弹窗页面
- **icons**: 工具栏图标文件配置

### vite.config.ts Build Config (关键修改)
```typescript
export default defineConfig({
  base: './',              // ✅ 使用相对路径（Chrome 插件必需）
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url))
      },
      output: {
        entryFileNames: 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]'
      }
    }
  }
})
```

### index.html (关键修改)
```html
<!DOCTYPE html>
<html lang="">
  <head>
    <!-- ✅ 移除 crossorigin，使用相对路径 -->
    <script type="module" src="/src/main.ts"></script>
  </head>
  <body>
    <div id="app"></div>
  </body>
</html>
```

### package.json (关键修改)
- **name**: "funscript-flow-chrome-extension" - Chrome 插件名称
- **version**: "1.0.0" - 版本号
- **scripts**: 添加了 "build:chrome" 脚本（可选）

## Development Mode

开发时使用默认命令：
```bash
pnpm dev          # 启动开发服务器 (http://localhost:5173)
pnpm build        # 生产构建（包含类型检查）
pnpm type-check   # 仅运行 TypeScript 类型检查
```

## Key Changes Summary

| 文件 | 修改内容 | 原因 |
|------|---------|------|
| `public/manifest.json` | ✅ 新增 - Chrome Manifest V3 配置 | Chrome 插件必需的配置文件 |
| `vite.config.ts` | ✅ 添加 `base: './'` | 确保输出使用相对路径，兼容 Chrome 插件加载 |
| `index.html` | ✅ 简化脚本引入 | 直接引用 `/src/main.ts`，Vite 会自动处理 |
| `package.json` | ✅ 更新 name 和 version | 符合 Chrome 插件规范 |
| `dist/index.html` | ✅ 自动生成相对路径引用 | Chrome 插件加载时的正确格式 |

## Troubleshooting

### 1. 加载后页面空白
- 检查 Console 是否有 CORS 错误
- 确保 manifest.json 中的 `action.default_popup` 指向正确的 HTML 文件

### 2. 图标不显示
- 替换 `public/icon-128.png` 为实际的 128x128px PNG 图片
- 重新构建项目：`pnpm build`

### 3. 权限不足
- 在 manifest.json 中添加所需的权限（如 "tabs", "storage" 等）
- Chrome 会提示用户授权所需权限

## Additional Features (可选)

### 添加背景服务 Worker
```json
{
  "background": {
    "service_worker": "background.js"
  }
}
```

### 添加内容脚本
```json
{
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content.js"]
    }
  ]
}
```

### 添加消息监听
在 `src/main.ts`中：
```typescript
import { createApp } from 'vue'
import { createPinia } from 'pinia'

createApp(App)
  .use(createPinia())
  .mount('#app')

// Chrome extension message API
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Received:', message)
  sendResponse({ status: 'ok' })
})
```

## Notes

1. ✅ **构建输出已优化** - `dist/index.html`使用相对路径，适合 Chrome 插件加载
2. ⚠️ **不要修改 dist 目录** - 每次重新构建时会被覆盖
3. 🎨 **图标替换** - 需要替换 `public/icon-128.png` 为实际的 PNG 图片
4. 🔒 **权限最小化** - 仅在需要时添加 manifest.json 中的权限
5. 🚀 **Manifest V3** - 这是 Chrome 插件的最新标准，推荐使用

## Testing Checklist

- [ ] 构建项目：`pnpm build`
- [ ] 检查 dist/目录结构
- [ ] 验证 manifest.json 配置正确
- [ ] 确认 icon-128.png 已替换为实际图片
- [ ] 在 Chrome://extensions/ 加载扩展
- [ ] 点击插件图标测试弹窗功能
- [ ] 检查 Console 是否有错误

## Resources

- [Chrome Extensions Documentation](https://developer.chrome.com/docs/extensions/)
- [Manifest V3 Migration Guide](https://developer.chrome.com/docs/extensions/mv3/migrate/)
- [Vite Chrome Extension Tutorial](https://github.com/aklinker1/vite-plugin-chrome-extension)

