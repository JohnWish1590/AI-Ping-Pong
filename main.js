const { app, BrowserWindow, session } = require("electron");
const path = require("path");
app.setName("AI 乒乓球");
app.setAppUserModelId("com.aipingpong.desktop");
app.setPath("userData", app.isPackaged ? path.join(app.getPath("appData"), "AI-Ping-Pong") : path.join(__dirname, "user-data"));

app.whenReady().then(() => {
  app.accessibilitySupportEnabled = true;
  const win = new BrowserWindow({
    width: 1500,
    height: 950,
    title: "AI 乒乓球",
    icon: path.join(__dirname, "icon.ico"),
    webPreferences: {
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.on("did-attach-webview", (_event, guest) => {
    if (guest.session !== session.fromPartition("persist:gemini")) return;
    guest.on("did-finish-load", () => {
      guest.setZoomFactor(1);
    });
    const isGemini = url => {
      try { const u = new URL(url); return u.protocol === "https:" && u.hostname === "gemini.google.com"; }
      catch { return false; }
    };
    const isGoogleLogin = url => {
      try { const u = new URL(url); return u.protocol === "https:" && u.hostname === "accounts.google.com"; }
      catch { return false; }
    };
    guest.on("will-navigate", (event, url) => {
      if (!isGemini(url) && !isGoogleLogin(url)) event.preventDefault();
    });
    guest.setWindowOpenHandler(({ url }) => {
      if (isGemini(url)) {
        guest.loadURL(url);
        return { action: "deny" };
      }
      return { action: isGoogleLogin(url) ? "allow" : "deny" };
    });
  });
  win.setMenuBarVisibility(false);
  win.maximize();
  win.loadFile("index.html");
});

app.on("window-all-closed", () => app.quit());
