# AI Ping Pong｜AI 乒乓球

将两个 AI 网页并排显示，把一侧的回答或已加载的对话放进另一侧的输入框，方便继续讨论和互相印证。

## 下载与使用

在 [GitHub Releases](https://github.com/JohnWish1590/AI-Ping-Pong/releases) 下载 `AI-Ping-Pong-0.2.0-Windows-x64.exe`，双击运行。无需安装 Node.js，也无需自行解压；首次启动可能需要一些时间。程序未经过代码签名，Windows 可能显示安全提示。

1. 左右面板分别选择 ChatGPT、Gemini、豆包或 DeepSeek，并使用自己的账号登录。
2. `Share left ➜ right` 或 `Share right ➜ left`：传递来源页面最后一条 AI 回答。
3. `Full L→R` 或 `Full R→L`：传递来源页面当前已加载的对话。
4. 检查目标输入框后，由你自己按 Enter 发送。目标已有草稿时，程序会停止填入，避免覆盖。

## 数据与限制

- 程序直接使用各服务的网页，不需要 API key；登录、可用地区和使用额度仍由各服务决定。
- 单文件版的网页登录数据保存在本机 `%APPDATA%\AI-Ping-Pong`。这是敏感数据，请不要上传或分享。源码运行版使用项目中的 `user-data` 文件夹，两者登录状态不互通。
- 完整模式只能获取页面当前已加载的文本，未加载历史、图片和附件可能不完整；超过约 120000 字符时保留较新的部分。
- 请在发送前确认目标服务适合接收所传内容。两侧原始对话不会自动合并。
- 网页改版可能导致侧边栏、内容提取或输入框适配失效；网页的语言、窗口宽度和登录状态也可能影响结果。
- 单文件版主要在 Windows x64 构建；运行时会使用临时文件。发布前请通过实际测试确认结果。

## 从源码运行

需要 Node.js 和 npm：

```powershell
npm install --no-audit --no-fund
npm start
```

按需设置自己的网络代理。构建 Windows x64 单文件版：`npm run build:portable`。输出位于 `dist`，请勿将本机登录数据打包或提交。

运行 `node --check main.js`、`node test-share.cjs` 和 `node test-navigation.cjs` 可进行语法及模拟检查；模拟测试不能替代真实网页测试。

## 致谢与许可

基于 [mananmaroo/ai-bridge](https://github.com/mananmaroo/ai-bridge) 改造，保留原作者的 [MIT 许可证和版权声明](LICENSE)。本项目与各 AI 服务提供商无官方关联。
