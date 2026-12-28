const { ALL, BROWSER, parseSite, pattern, matches, grant, load, has, addSite, removeSites, declined, refusal, shows } = BiscuitsSites;
const $ = (id) => document.getElementById(id);
let site; // the current tab's site, or null
let web; // the current tab is an http(s) page
let click; // what the button does now; set ahead of time so the click keeps its user gesture

const retry = (message) => ($('error').textContent = `${message} Press the button to try again.`);

async function render() {
  const state = await load();
  document.querySelector(`input[value="${state.mode}"]`).checked = true;
  const { siteMode } = state;
  $('setup').hidden = !!siteMode;
  $('status').hidden = $('action').hidden = $('sites').hidden = !siteMode;
  if (!siteMode) return;

  const pick = siteMode === 'pick';
  $('modeName').textContent = pick ? 'Only sites you pick ·' : 'All sites except excluded ·';
  const list = pick ? 'picked' : 'excluded';
  $('sites').textContent = `See and edit ${pick ? 'my' : 'excluded'} sites (${state[list].length})`;
  const listed = site ? state[list].filter((s) => matches(site, s)) : [];
  const allAccess = pick || (await has(ALL));
  const access = pick ? (await Promise.all(listed.map((s) => has(pattern(s))))).includes(true) : allAccess;
  const running = !!site && access && (pick ? listed.length > 0 : listed.length === 0);

  $('host').textContent = site ?? 'This page';
  $('dot').className = running ? 'dot on' : 'dot';
  $('note').textContent = !site
    ? web
      ? 'This address can’t be added or excluded'
      : 'Biscuits can’t run on this kind of page'
    : running
      ? 'Biscuits is running here'
      : !allAccess
        ? `${BROWSER} is no longer letting Biscuits see all sites`
        : pick
          ? 'Biscuits can’t see this site'
          : 'Excluded: Biscuits leaves it alone';

  const button = $('action');
  button.hidden = !site && allAccess;
  button.className = '';
  if (!allAccess) {
    button.textContent = 'Allow access to all sites';
    button.className = 'primary';
    click = () => grant([ALL], {}).then((ok) => ok || retry('Access to all sites wasn’t allowed, so Biscuits stays paused.'));
  } else if (pick && !(listed.length && access)) {
    const target = listed[0] ?? site;
    button.textContent = 'Add this site';
    button.className = 'primary';
    click = () => addSite(state, list, target).then((ok) => ok || retry(declined(target, listed.length > 0)));
  } else if (listed.length) {
    button.textContent = pick ? 'Remove this site' : 'Stop excluding this site';
    click = () => removeSites(state, list, listed);
  } else {
    button.textContent = 'Exclude this site';
    click = () => addSite(state, list, site);
  }
}

// The popup may have closed at Chrome's prompt; explain a refusal on the next open.
async function explainRefusal() {
  const message = await refusal(site);
  if (message) retry(message);
}

$('action').addEventListener('click', () => {
  $('error').textContent = '';
  click();
});
document.addEventListener('change', (event) => chrome.storage.local.set({ mode: event.target.value }));
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  web = /^https?:/.test(tab?.url);
  site = web ? parseSite(tab.url) : null;
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.picked) $('error').textContent = ''; // e.g. the prompt still up was allowed after all
    if (shows(changes)) render();
  });
  render();
  explainRefusal();
});
