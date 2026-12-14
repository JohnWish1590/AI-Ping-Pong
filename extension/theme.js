// Shared by the workspace and preview. Switching appearance never reloads a provider.
(() => {
  "use strict";
  const key = "aiPingPongAppearance";
  const styles = ["porcelain", "nightfall", "ink"];
  const group = document.querySelector(".appearance");
  for (const id of styles) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.style = id;
    const sample = document.createElement("span");
    sample.className = "swatch";
    sample.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.dataset.i18n = id;
    button.append(sample, label);
    button.addEventListener("click", async () => {
      try {
        await chrome.storage.local.set({ [key]: id });
      } catch {
        const toast = document.getElementById("toast");
        toast.textContent = AiPingPongI18n.t(document.documentElement.lang === "en" ? "en" : "zh", "appearanceError");
        toast.style.display = "block";
        setTimeout(() => { toast.style.display = "none"; }, 3000);
      }
    });
    group.append(button);
  }

  function apply(value) {
    const id = styles.includes(value) ? value : "nightfall";
    document.documentElement.dataset.style = id;
    for (const button of group.children) {
      button.setAttribute("aria-pressed", String(button.dataset.style === id));
    }
    document.dispatchEvent(new Event("appearancechange"));
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[key]) apply(changes[key].newValue);
  });
  chrome.storage.local.get(key).then(data => apply(data[key]), () => apply());
})();
