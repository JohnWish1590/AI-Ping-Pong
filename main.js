const { app, BrowserWindow } = require("electron");
const path = require("path");
app.setName("AI 乒乓球");
app.setAppUserModelId("com.aipingpong.desktop");
app.setPath("userData", path.join(__dirname, "user-data"));

app.whenReady().then(() => {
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
  win.setMenuBarVisibility(false);
  win.loadFile("index.html");
});

app.on("window-all-closed", () => app.quit());
