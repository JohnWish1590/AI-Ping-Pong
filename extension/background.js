"use strict";

async function openOrFocusPanel() {
  const panelUrl = chrome.runtime.getURL("panel.html");
  const panels = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [panelUrl] });
  if (panels.length > 0) {
    const existing = await chrome.tabs.get(panels[0].tabId);
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: panelUrl });
}

chrome.action.onClicked.addListener(() => {
  openOrFocusPanel();
});

const PANEL = chrome.runtime.getURL("panel.html");
const INDEX = "aiPingPongObservedV2";
const EXPORT = "aiPingPongExportDraft";
const TTL = 24 * 3600000;
const local = chrome.storage.local;
local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

async function configurePanel(tabId, enable) {
  const dnr = chrome.declarativeNetRequest;
  const current = await dnr.getSessionRules();
  const removeRuleIds = current.filter(r => r.condition.tabIds?.includes(tabId)).map(r => r.id);
  if (!enable && !removeRuleIds.length) return;
  const addRules = [];
  if (enable) {
    const templates = await (await fetch(chrome.runtime.getURL("rules/frame-rules.json"))).json();
    let id = Math.max(0, ...current.map(r => r.id));
    for (const rule of templates) {
      rule.id = ++id;
      rule.condition.tabIds = [tabId];
      rule.condition.initiatorDomains = [chrome.runtime.id];
      addRules.push(rule);
    }
  }
  await dnr.updateSessionRules({ removeRuleIds, addRules });
}

// Serialize read/modify/write pairs across frames and tabs.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

async function pruneDrafts(clear = false) {
  const saved = await local.get(null);
  const keys = Object.keys(saved).filter(k => k.startsWith(EXPORT + ":") && !k.endsWith(":view"))
    .sort((a, b) => Date.parse(saved[b].createdAt) - Date.parse(saved[a].createdAt));
  const remove = ["aiPingPongMsgTimestamps"];
  if (clear) remove.push(INDEX, EXPORT, ...Object.keys(saved).filter(k => k.startsWith(EXPORT + ":")));
  keys.forEach((key, i) => {
    if (clear || i >= 5 || !(Date.parse(saved[key].createdAt) > Date.now() - TTL)) {
      remove.push(key, key + ":view");
    }
  });
  await local.remove(remove);
}

async function handle(request, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null) return;
  if (sender.url === PANEL && sender.frameId === 0) {
    if (request.action === "ENABLE") {
      await configurePanel(tabId, true);
      await pruneDrafts();
      return true;
    }
    if (request.action === "CLEAR") {
      await pruneDrafts(true);
      await local.set({ aiPingPongCleared: Date.now() });
      return true;
    }
    if (request.action === "SAVE_EXPORT") {
      const id = crypto.randomUUID();
      const key = EXPORT + ":" + id;
      await local.set({ [key]: request.draft });
      await pruneDrafts();
      return id;
    }
  }
  if (request.action === "TIMES" && sender.frameId > 0) {
    const rules = await chrome.declarativeNetRequest.getSessionRules();
    if (!rules.some(r => r.condition.tabIds?.includes(tabId))) return;
    const now = Date.now();
    const index = (await local.get(INDEX))[INDEX] || {};
    const entries = Object.entries(request.entries || {});
    for (const [key, value] of entries) {
      if (/^[a-f0-9]{64}$/.test(key) && value <= now && value > now - TTL) {
        index[key] = Math.min(index[key] || now, value);
      }
    }
    const bounded = Object.fromEntries(Object.entries(index).filter(([, ts]) => ts > now - TTL)
      .sort((a,b) => b[1] - a[1]).slice(0,600));
    if (entries.length || Object.keys(index).length !== Object.keys(bounded).length) await local.set({ [INDEX]: bounded });
    return bounded;
  }
}

chrome.runtime.onMessage.addListener((request, sender, reply) => {
  enqueue(() => handle(request, sender)).then(reply, () => reply(null));
  return true;
});
chrome.tabs.onRemoved.addListener(tabId => enqueue(() => configurePanel(tabId, false)));
chrome.runtime.onInstalled.addListener(() => enqueue(() => pruneDrafts()));
chrome.runtime.onStartup.addListener(() => enqueue(() => pruneDrafts()));
