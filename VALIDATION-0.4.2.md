# 0.4.2 检查记录

日期：2026-12-06。环境：Windows / PowerShell，Node.js 24.13.1。检查对象为本仓库浏览器扩展源码，不是历史桌面版。

## 已执行并通过

```powershell
node --check extension/background.js
node --check extension/content-script.js
node --check extension/panel.js
node --check extension/export.js
node scripts/verify-extension.cjs
```

4 个脚本的 `node --check` 通过；离线脚本输出 **13 组检查通过**：

1. 4 个扩展 JavaScript 脚本语法解析。
2. manifest、package、锁文件两处版本、帮助版本一致（0.4.2）。
3. manifest 引用资源存在，响应头规则 ID 唯一且限定为 `sub_frame`，权限与当前声明一致。
4. 两个 HTML 页面的本地脚本、样式和图标引用存在。
5. 模拟普通 HTML 表格保留 3 列 / 2 行正文及表头，压缩单元格多余空白。
6. ChatGPT 模拟 DOM：单条只返回最后回答，完整包含前后问答。
7. Gemini 模拟 DOM：同上。
8. 豆包模拟 DOM：同上。
9. DeepSeek 模拟 DOM：同上。
10. 模拟输入框已有草稿时不写入，无输入框返回 NOINPUT，空框仅执行文本填入。
11. 模拟四平台导出不丢平台，独立消息按可用时间排列。
12. 模拟纯转发折叠，回答保留来源引用关系。
13. 预览数据的空行开关、表格块、平台筛选、保留选项及编号。

脚本用最小 DOM 对象和内存中的源码副本暴露函数，不改变安装版代码、不操作浏览器、不联网、不读取真实对话或登录信息。它可在无 npm 依赖的情况下运行。

另执行 `git diff --check`（通过），核对 18 处本地文档链接（均存在）；提交清单排除 `node_modules/`、`dist/`、`user-data/` 和浏览器生成的 `extension/_metadata/`。

## 检查不覆盖的范围

- 四家网站最新 DOM、真实账号登录、验证码和所有左右平台组合。
- 流式生成结束时的真实抓取时序，后台隐藏面板完整性，多个浏览器 frame 的时间索引并发保存。
- 浏览器中的实际表格视觉效果、PNG 栅格绘制、PDF 分页、剪贴板和图片跨域读取。
- 跨平台真实时间顺序、所有历史消息、复杂表格和去重识别的正确率。
- Chrome / Edge 的所有版本及隐私配置，macOS / Linux 运行效果。

本次没有重新登录、发送 AI 测试消息或重新打包 Windows 程序。此前用户反馈可使用的场景与本次静态 / 模拟检查应分开理解，不能据此写成全组合端到端通过。遗留问题见 [KNOWN-ISSUES](KNOWN-ISSUES.md)。
