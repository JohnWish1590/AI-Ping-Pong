# AI Ping Pong｜AI 乒乓球

让 ChatGPT 和 Gemini 网页并排显示，把一边的回答传到另一边，继续讨论或互相印证。基于 [ai-bridge](https://github.com/mananmaroo/ai-bridge) 改造，保留原作者的 MIT 许可证及版权声明。

## 当前功能

- 左边固定 ChatGPT，右边固定 Gemini；分别使用自己的网页账号登录，无需 API key。
- `Share left ➜ right` / `Share right ➜ left`：只分享来源页面的最后一条 AI 回答。
- `Full L→R` / `Full R→L`：分享当前页面已加载的对话内容。
- 分享只填入目标输入框，需要自己检查并按 Enter 发送；目标输入框已有草稿时会停止。
- 两边登录状态分别保存在本机 `user-data` 中，不要将此目录上传或分享。

目前仅适配 ChatGPT 与 Gemini；其他 AI 平台尚未适配。网页版改动可能导致提取或填入失效，本版本尚需真实网页双向操作验证。

## Windows 运行

需要 Node.js 和 npm。下载源码，在项目目录打开 PowerShell：

```powershell
npm install --no-audit --no-fund
npm start
```

如网络环境需要代理，请按自己的代理地址设置，例如：

```powershell
$env:HTTP_PROXY='http://127.0.0.1:7897'
$env:HTTPS_PROXY='http://127.0.0.1:7897'
$env:NO_PROXY='localhost,127.0.0.1,::1'
npm install --no-audit --no-fund
```

启动后分别登录左右两侧。首次登录或验证由账号持有人完成。软件使用各服务网页，受其地区、登录和使用额度限制。

## 注意事项

完整对话只包含网页当前加载的文本，未加载的历史、图片和附件可能不完整；超过约 120000 字符时保留较新的部分。传递内容前请确认目标服务适合接收这些信息。两边原生对话不会合并，完整模式的提示词可能要求目标模型接续处理。网页界面变化后可能需要更新适配。

## 开发与许可

运行 `node --check main.js` 和 `node test-share.cjs` 可做语法与模拟测试；模拟通过不代表真实网站验收通过。源代码以 [MIT License](LICENSE) 发布，原始项目版权归 Manan Maroo 所有。
