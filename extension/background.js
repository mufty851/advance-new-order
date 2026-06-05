// Minimal service worker. Extension is popup-driven; background is here only to satisfy
// MV3 expectations and to give us a place to add cross-tab features later.
chrome.runtime.onInstalled.addListener(() => {
  console.log('Advance New Order extension installed.');
});
