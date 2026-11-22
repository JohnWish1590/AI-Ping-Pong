const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const handlers = {};
const geminiSession = {};
let attached, openHandler, navigate, loaded;
const guest = {
  session: geminiSession,
  on(event, fn) { if (event === "will-navigate") navigate = fn; },
  setWindowOpenHandler(fn) { openHandler = fn; },
  loadURL(url) { loaded = url; }
};
class BrowserWindow {
  constructor() { this.webContents = { on(event, fn) { attached = fn; } }; }
  setMenuBarVisibility() {}
  maximize() {}
  loadFile() {}
}
const app = { setName() {}, setAppUserModelId() {}, setPath() {}, whenReady() { return { then(fn) { fn(); } }; }, on(name, fn) { handlers[name] = fn; } };
const session = { fromPartition() { return geminiSession; } };
vm.runInNewContext(fs.readFileSync("main.js", "utf8"), {
  require(name) { return name === "electron" ? { app, BrowserWindow, session } : require(name); },
  __dirname: process.cwd(), URL
});
attached(null, guest);
function blocked(url) { let stopped = false; navigate({ preventDefault() { stopped = true; } }, url); return stopped; }
assert(!blocked("https://gemini.google.com/app"));
assert(!blocked("https://accounts.google.com/signin"));
assert(blocked("https://www.google.com/"));
assert(blocked("https://gemini.google.com.example.org/"));
assert.equal(openHandler({ url: "https://gemini.google.com/app" }).action, "deny");
assert.equal(loaded, "https://gemini.google.com/app");
assert.equal(openHandler({ url: "https://accounts.google.com/signin" }).action, "allow");
assert.equal(openHandler({ url: "https://www.google.com/" }).action, "deny");
console.log("Gemini navigation and login exceptions PASS");
