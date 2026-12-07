void (async () => {
  const { watchFluentRead } = await import(chrome.runtime.getURL("fluentread-card.js"));
  const { folioFluentReadEnabled } = await chrome.storage.local.get("folioFluentReadEnabled");
  if (!folioFluentReadEnabled) return;
  const stop = watchFluentRead();
  chrome.storage.onChanged.addListener(function changed(changes, area) {
    if (area === "local" && changes.folioFluentReadEnabled?.newValue === false) {
      stop();
      chrome.storage.onChanged.removeListener(changed);
    }
  });
})();
