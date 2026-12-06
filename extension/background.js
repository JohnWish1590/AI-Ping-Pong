"use strict";

async function openOrFocusPanel() {
  const panelUrl = chrome.runtime.getURL("panel.html");
  const tabs = await chrome.tabs.query({ url: panelUrl });
  if (tabs.length > 0) {
    const existing = tabs[0];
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
