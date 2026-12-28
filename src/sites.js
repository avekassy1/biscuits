// Which sites Biscuits runs on. Loaded by the service worker, the extension pages, the content script and node:test.
(() => {
  const ALL = '*://*/*';
  // For the messages that name the browser.
  const UA = globalThis.navigator?.userAgent ?? '';
  const BROWSER = UA.includes('Firefox/') ? 'Firefox' : UA.includes('Edg/') ? 'Edge' : 'Chrome';
  const IP = /^(\d+(\.\d+){3}|\[[0-9a-f:]+\])$/; // v4, or bracketed v6 as URL.hostname gives it
  // Domains whose subdomains belong to different owners: listing one would cover all of them.
  // ponytail: a short heuristic, not the Public Suffix List; rarer suffixes get through. Bundle the PSL if that matters.
  const SUFFIX =
    /^((ac|co|com|edu|gob|gouv|gov|govt|ltd|me|mil|ne|net|nic|or|org|plc|res|sch)\.[a-z]{2}|(nhs|police)\.uk|(github|gitlab)\.io|(pages|workers)\.dev|(netlify|vercel|web)\.app|(appspot|blogspot|herokuapp|firebaseapp)\.com|(azurewebsites|cloudfront)\.net)$/;

  function parseSite(text) {
    let s = text.trim();
    if (!s || /[\s*@]/.test(s)) return null;
    if (!/^[a-z]+:\/\//i.test(s)) s = 'http://' + s;
    let url;
    try {
      url = new URL(s);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol)) return null;
    let host = url.hostname.replace(/\.$/, '');
    const bare = host.replace(/^www\./, '');
    if (SUFFIX.test(host)) return null;
    if (!SUFFIX.test(bare)) host = bare; // www.gov.uk must not become all of gov.uk
    if (host === 'localhost' || IP.test(host)) return host;
    return /^([a-z0-9_-]+\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(host) ? host : null;
  }

  const pattern = (site) => (site === 'localhost' || IP.test(site) ? `*://${site}/*` : `*://*.${site}/*`);
  const matches = (host, site) => host === site || host.endsWith('.' + site);
  // Whether access to `outer` includes `inner`: IPs and localhost cover no subdomains.
  const covers = (outer, inner) => pattern(outer).startsWith('*://*.') && matches(inner, outer);

  // What content scripts obey. `allowed` = picked sites Chrome grants access to.
  function ruleFor({ siteMode, excluded = [] }, allowed, allGranted) {
    if (siteMode === 'pick') return { siteMode, sites: allowed };
    if (siteMode === 'except' && allGranted) return { siteMode, sites: excluded };
    return null;
  }

  function runsOn(rule, host) {
    if (!rule || !host) return false;
    return rule.sites.some((site) => matches(host, site)) === (rule.siteMode === 'pick');
  }

  // Host of the tab's top page. '' (never run) when Chrome hides it.
  function topHost(origin, ancestorOrigins) {
    const top = ancestorOrigins[ancestorOrigins.length - 1] ?? origin;
    return top === 'null' ? '' : new URL(top).hostname.replace(/\.$/, '');
  }

  // --- chrome.* helpers ---
  // permissions.request can close the popup before it answers, so the change to make is stored first
  // and whoever is still alive (the page, or the service worker on permissions.onAdded) applies it.
  // A refusal with nobody alive fires nothing, so a stored change expires: a later, unrelated grant
  // must not apply it.
  const PENDING_MS = 5 * 60_000;
  const stale = (pending) => !(Date.now() - pending.at < PENDING_MS);

  // `answered`: Chrome has just said yes to this very request, so age does not matter.
  async function commit(answered) {
    const { pending, picked } = await chrome.storage.local.get({ pending: null, picked: [] });
    if (!pending || (!answered && stale(pending))) return;
    if (!(await chrome.permissions.contains({ origins: pending.origins }))) return;
    // Merge into the list as it is now: a pending change can be applied some time later.
    const { site: added, replaces } = pending;
    // An edit: the old site and its grant go only now that the new one is allowed. A grant that
    // included the new site was dropped before asking (see editSite): dropping it again would take both.
    if (replaces && !covers(replaces, added)) return removeSites({ picked }, 'picked', [replaces], added);
    const site = added && { picked: [...new Set([...picked.filter((s) => s !== replaces), added])].sort() };
    await chrome.storage.local.set({ ...pending.set, ...site });
    await chrome.storage.local.remove('pending');
  }

  // Call straight from a click or submit: Chrome needs the user gesture. `site` joins the pick list,
  // in place of `replaces` if given.
  function grant(origins, set, site, replaces) {
    chrome.storage.local.set({ pending: { origins, set, site, replaces, at: Date.now() } });
    return chrome.permissions.request({ origins }).then(async (granted) => {
      if (granted) await commit(true);
      else await chrome.storage.local.remove('pending');
      return granted;
    });
  }

  const declined = (site, listed, replaces) =>
    `Access to ${site} wasn’t allowed, so ${replaces ? `${replaces} is unchanged` : listed ? 'Biscuits still can’t run there' : 'it wasn’t added'}.`;

  // What to say about an unanswered add for this host, if anything. The prompt may still be up, so
  // the change is only dropped once it has expired.
  async function refusal(host) {
    const { pending, picked } = await chrome.storage.local.get({ pending: null, picked: [] });
    if (!host || !pending?.site || !matches(host, pending.site)) return null;
    if (await chrome.permissions.contains({ origins: pending.origins })) return null;
    if (stale(pending)) await chrome.storage.local.remove('pending');
    return declined(pending.site, picked.includes(pending.site), pending.replaces);
  }

  const load = () =>
    chrome.storage.local.get({ siteMode: null, picked: [], excluded: [], mode: 'gb', underline: true, hover: true, pending: null });
  const has = (origin) => chrome.permissions.contains({ origins: [origin] });

  // Adding to the pick list needs Chrome's permission while in pick mode; other additions do not.
  async function addSite(state, list, site) {
    if (list === 'picked' && state.siteMode === 'pick') return grant([pattern(site)], {}, site);
    await chrome.storage.local.set({ [list]: [...new Set([...state[list], site])].sort() });
    return true;
  }

  // Call straight from a click (see grant). `added` takes the removed sites' place (an edit).
  async function removeSites(state, list, sites, added) {
    const rest = state[list].filter((s) => !sites.includes(s));
    if (added && !rest.includes(added)) rest.push(added);
    rest.sort();
    chrome.storage.local.remove('pending');
    const saved = chrome.storage.local.set({ [list]: rest });
    if (list === 'picked') {
      // Every removed site's own grant goes, even one a listed parent covers: it must not outlive the parent.
      // Fails harmlessly for access Chrome does not let us drop.
      const removed = chrome.permissions.remove({ origins: sites.map(pattern) }).catch(() => {});
      // A listed child may have been relying on the grant just dropped; ask for its own (no prompt:
      // Chrome remembers it was allowed).
      const children = rest.filter((s) => sites.some((gone) => matches(s, gone))).map(pattern);
      if (children.length) await chrome.permissions.request({ origins: children }).catch(() => {});
      await removed;
    }
    await saved;
  }

  // Call straight from a submit (see grant).
  async function editSite(state, list, from, to) {
    if (from === to) return true;
    if (list === 'picked' && state.siteMode === 'pick') {
      let kept = [];
      // Narrowing: the old grant includes the new one, so it goes first, and the new one (with any
      // other listed subdomain that relied on it) is asked for in the same click. No prompt if we had it.
      if (covers(from, to)) {
        chrome.permissions.remove({ origins: [pattern(from)] }).catch(() => {});
        kept = state.picked.filter((s) => s !== from && matches(s, from));
      }
      return grant([to, ...kept].map(pattern), {}, to, from);
    }
    await removeSites(state, list, [from], to);
    return true;
  }

  // Call straight from a click or submit (see grant).
  function pickOnly(set, picked) {
    chrome.storage.local.remove('pending');
    chrome.storage.local.set(set);
    chrome.permissions.remove({ origins: [ALL] }).catch(() => {});
    const origins = picked.map(pattern);
    return origins.length ? grant(origins, {}) : Promise.resolve(true);
  }

  // Hovers, counted on this device only. At 30, offer once ever to hide the underlines. Only the
  // service worker calls this: one queue, so tabs cannot overwrite each other's counts.
  let counting = Promise.resolve();
  function countHover(canOffer) {
    const count = counting.then(async () => {
      const { hovers, offered } = await chrome.storage.local.get({ hovers: 0, offered: false });
      if (offered) return false;
      const offer = canOffer && hovers + 1 >= 30;
      await chrome.storage.local.set({ hovers: hovers + 1, offered: offer });
      return offer;
    });
    counting = count.catch(() => {});
    return count;
  }

  // Whether a storage change alters anything the popup or settings page shows.
  const shows = (changes) => Object.keys(changes).some((key) => !['pending', 'hovers', 'offered'].includes(key));

  const api = {
    ALL,
    BROWSER,
    parseSite,
    pattern,
    matches,
    ruleFor,
    runsOn,
    topHost,
    commit,
    grant,
    declined,
    refusal,
    load,
    has,
    addSite,
    removeSites,
    editSite,
    pickOnly,
    countHover,
    shows,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.BiscuitsSites = api;
})();
