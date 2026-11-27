// Clicking the toolbar icon opens the options page.
chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});
