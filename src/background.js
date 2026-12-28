// Keeps the registered content script and the stored rule in step with the settings and with
// what Chrome currently allows.
// Chrome and Edge run this as a service worker. Firefox runs an event page, whose manifest loads sites.js first.
if (typeof importScripts === 'function') importScripts('sites.js');
const { ALL, pattern, ruleFor, commit, load, has, countHover } = BiscuitsSites;
const ID = 'biscuits';
const JS = ['src/spelling-data.js', 'src/vocab.js', 'src/sites.js', 'src/swap.js', 'src/content.js'];
const CSS = ['src/content.css'];

async function apply() {
  const state = await load();
  const allowed = [];
  if (state.siteMode === 'pick') {
    for (const site of state.picked) if (await has(pattern(site))) allowed.push(site);
  }
  const rule = ruleFor(state, allowed, await has(ALL));
  await chrome.storage.local.set({ rule });

  const matches = !rule ? [] : rule.siteMode === 'pick' ? allowed.map(pattern) : [ALL];
  // Chrome clears registrations when the extension updates, so always compare with what is there.
  const [old] = await chrome.scripting.getRegisteredContentScripts({ ids: [ID] });
  if (!matches.length) {
    if (old) await chrome.scripting.unregisterContentScripts({ ids: [ID] });
    return;
  }
  const script = { id: ID, matches, js: JS, css: CSS, allFrames: true, matchOriginAsFallback: true, runAt: 'document_idle' };
  await chrome.scripting[old ? 'updateContentScripts' : 'registerContentScripts']([script]);
  if (old && String([...old.matches].sort()) === String([...matches].sort())) return;

  // Registration only covers future loads. Restricted pages reject; skip them.
  for (const { id: tabId } of await chrome.tabs.query({ url: matches })) {
    const target = { tabId, allFrames: true };
    chrome.scripting.insertCSS({ target, files: CSS }).catch(() => {});
    chrome.scripting.executeScript({ target, files: JS }).catch(() => {});
  }
}

let queue = Promise.resolve();
const sync = () => (queue = queue.then(apply).catch(console.error));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.siteMode || changes.picked || changes.excluded)) sync();
});
chrome.permissions.onAdded.addListener(() => commit().then(sync));
chrome.runtime.onMessage.addListener(({ hover }, _sender, reply) => {
  if (!hover) return;
  countHover(hover.canOffer).then(reply);
  return true; // reply comes later
});
chrome.permissions.onRemoved.addListener(sync);
chrome.runtime.onStartup.addListener(sync);
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await sync();
  const { siteMode } = await load();
  // Also on update: v1 users have not chosen yet.
  if (!siteMode && (reason === 'install' || reason === 'update')) chrome.tabs.create({ url: 'pages/onboarding.html' });
});
