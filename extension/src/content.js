// DOM side: only ever rewrites text node data. Underlines use the CSS Custom Highlight API.
(() => {
  // Injected both by registration and into already open tabs; run once. After an update or reload the
  // old instance is orphaned but still holds the page's own words: have it put them back first.
  if (globalThis.biscuitsAlive?.()) return;
  document.dispatchEvent(new CustomEvent('biscuits-replace'));
  // Swaps still marked belong to a version that cannot hand them back (v1). Swapping again would treat
  // them as the page's words, so leave this page alone until it is reloaded.
  if (CSS.highlights.get('biscuits-swap')?.size) return;
  globalThis.biscuitsAlive = () => !!chrome.runtime?.id;
  const listening = new AbortController();
  const capture = { capture: true, signal: listening.signal };

  const SKIP = new Set(
    'head title script style noscript template code pre kbd samp var textarea input select option optgroup datalist math'.split(' '),
  );
  const { gb, us } = Biscuits.buildDictionary(BiscuitsSpelling, BiscuitsVocab);
  const dictionaries = { gb, us };

  let mode = 'off';
  const states = new WeakMap(); // text node -> { original, text, swaps, ranges }
  const roots = new Set([document]);
  const highlight = new Highlight();
  CSS.highlights.set('biscuits-swap', highlight);
  const shadowStyles = new WeakMap();

  const tip = document.createElement('div');
  tip.setAttribute('popover', 'manual');
  tip.setAttribute('role', 'tooltip');
  tip.style.cssText =
    'all:initial;position:fixed;inset:auto;margin:0;padding:6px 8px;max-width:280px;border-radius:4px;' +
    'background:#222;color:#fff;font:13px/1.4 system-ui,sans-serif;pointer-events:none;z-index:2147483647';

  function skipped(node) {
    if (document.designMode === 'on') return true;
    let lang;
    for (let el = node.parentNode; el; el = el.parentNode ?? el.host) {
      if (el.nodeType !== Node.ELEMENT_NODE) continue;
      if (el === tip || SKIP.has(el.localName) || el.isContentEditable || el.getAttribute('role') === 'textbox') return true;
      lang ??= el.getAttribute('lang') || undefined;
    }
    return lang !== undefined && !/^en\b/i.test(lang); // don't "translate" other languages
  }

  function forgetRanges(state) {
    state.ranges.forEach((r) => highlight.delete(r));
    state.ranges = [];
  }

  function underlineStyle(root) {
    if (root === document || !(root instanceof ShadowRoot)) return; // documents get content.css
    let style = shadowStyles.get(root);
    if (!style) {
      style = document.createElement('style');
      style.textContent = '::highlight(biscuits-swap) { text-decoration: underline dotted; }';
      shadowStyles.set(root, style);
    }
    if (!style.isConnected) root.append(style);
  }

  function render(node) {
    let state = states.get(node);
    const data = node.data;
    if (!state && (mode === 'off' || !/\p{L}{2}/u.test(data))) return;

    const applied = mode === 'off' || skipped(node) ? 'off' : mode;
    // Rescans: nothing to redo for text we already found nothing to swap in.
    if (state && !state.swaps.length && state.applied === applied && state.text === data) return;

    // What the page really said, allowing for its edits since we last wrote.
    const original = state ? Biscuits.restoreOriginal(data, state) : data;
    const result = applied === 'off' ? { text: original, swaps: [] } : Biscuits.swapText(original, dictionaries[applied]);

    if (state) forgetRanges(state);
    state = { original, text: result.text, swaps: result.swaps, applied, ranges: [] };
    states.set(node, state);
    if (data !== result.text) node.data = result.text; // the echo of this edit renders to the same text

    for (const swap of state.swaps) {
      const range = document.createRange();
      range.setStart(node, swap.start);
      range.setEnd(node, swap.end);
      state.ranges.push(range);
      highlight.add(range);
    }
    if (state.swaps.length) underlineStyle(node.getRootNode());
  }

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) return render(node);
    if (node === tip || node.localName === 'script' || node.localName === 'style') return;
    if (node.shadowRoot) {
      roots.add(node.shadowRoot);
      observe(node.shadowRoot);
      walk(node.shadowRoot);
    }
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
  }

  // Drop references to removed content. The WeakMap keeps originals in case it is re-inserted.
  function forget(node) {
    const state = states.get(node);
    if (state) forgetRanges(state);
    if (node.shadowRoot) {
      roots.delete(node.shadowRoot);
      forget(node.shadowRoot);
    }
    for (let child = node.firstChild; child; child = child.nextSibling) forget(child);
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') render(record.target);
      else if (record.type === 'attributes') walk(record.target);
      else {
        record.removedNodes.forEach((n) => n.isConnected || forget(n));
        record.addedNodes.forEach((n) => n.isConnected && walk(n));
      }
    }
  });
  const observe = (root) =>
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['contenteditable', 'lang', 'role'],
    });

  const walkAll = () => roots.forEach(walk); // Set iteration also visits roots added on the way

  function setMode(next) {
    const idle = mode === 'off' && next === 'off'; // excluded or Off: nothing to swap or restore
    mode = next;
    hideTip();
    if (!idle) walkAll();
  }

  // Ranges stay tracked without the underline, so hover still finds them. Covers shadow roots too.
  const showUnderlines = (on) => CSS.highlights[on ? 'set' : 'delete']('biscuits-swap', highlight);

  // --- hover ---
  function swapAt(element, x, y) {
    for (let node = element?.firstChild; node; node = node.nextSibling) {
      const state = states.get(node);
      if (!state) continue;
      for (let i = 0; i < state.ranges.length; i++) {
        for (const box of state.ranges[i].getClientRects()) {
          if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
            const { start, end, original } = state.swaps[i];
            return { original, replacement: state.text.slice(start, end), range: state.ranges[i] };
          }
        }
      }
    }
  }

  let hovered = null; // the swapped word under the pointer, so each visit counts once
  let offering = false; // the tooltip has buttons: it stays put and takes clicks

  function hideTip() {
    hovered = null;
    offering = false;
    tip.style.pointerEvents = 'none';
    if (tip.isConnected) tip.remove();
  }

  function showTip() {
    if (tip.isConnected) return;
    document.documentElement.append(tip);
    tip.showPopover?.(); // top layer, so it shows above modal dialogs
  }

  // The service worker counts (see countHover). Under a modal dialog the offer's buttons could not be
  // clicked, so it waits for a later hover.
  const countHover = () =>
    chrome.runtime.sendMessage({ hover: { canOffer: settings.underline && !document.querySelector('dialog:modal') } });

  function offerToHide() {
    offering = true;
    tip.style.pointerEvents = 'auto';
    const button = (label, set) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'all:initial;cursor:pointer;margin:6px 6px 0 0;padding:4px 8px;border:1px solid #fff;border-radius:4px;' +
        'color:#fff;font:13px/1.4 system-ui,sans-serif';
      b.addEventListener('click', (event) => {
        if (!event.isTrusted) return;
        hideTip();
        if (set) chrome.storage.local.set(set);
      });
      return b;
    };
    const row = document.createElement('div');
    row.append(button('Hide underlines', { underline: false }), button('Keep them'));
    tip.append(row);
    showTip(); // the pointer may already have moved off the word
  }

  function onMove(event) {
    if (offering) return;
    const hit = settings?.hover && swapAt(event.composedPath()[0], event.clientX, event.clientY);
    if (!hit) return hideTip();
    let text = `Originally: ${hit.original}`;
    if (/cookie/i.test(hit.original) && /biscuit/i.test(hit.replacement)) {
      text += '. Web cookies are still “cookies” in British English.';
    }
    if (tip.textContent !== text) tip.textContent = text;
    showTip();
    tip.style.left = `${Math.max(0, Math.min(event.clientX + 12, innerWidth - tip.offsetWidth - 4))}px`;
    // Leave room for the offer's buttons below the text.
    tip.style.top = `${event.clientY + 58 + tip.offsetHeight > innerHeight ? event.clientY - tip.offsetHeight - 48 : event.clientY + 18}px`;
    if (hit.range !== hovered) {
      hovered = hit.range;
      countHover().then((offer) => offer && offerToHide());
    }
  }

  observe(document);
  addEventListener('mousemove', onMove, { ...capture, passive: true });
  addEventListener('scroll', () => offering || hideTip(), { ...capture, passive: true });
  addEventListener('keydown', (event) => event.key === 'Escape' && hideTip(), capture);
  addEventListener('mousedown', (event) => offering && !event.composedPath().includes(tip) && hideTip(), capture);

  const top = BiscuitsSites.topHost(self.origin === 'null' ? location.origin : self.origin, [...location.ancestorOrigins]);
  let settings;
  const apply = () => {
    showUnderlines(settings.underline);
    setMode(BiscuitsSites.runsOn(settings.rule, top) ? settings.mode : 'off');
  };
  const refresh = () =>
    chrome.storage.local.get({ mode: 'gb', rule: null, underline: true, hover: true }).then((stored) => {
      settings = stored;
      apply();
    });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && ['mode', 'rule', 'underline', 'hover'].some((key) => changes[key])) refresh();
  });
  document.addEventListener(
    'biscuits-replace',
    () => {
      setMode('off'); // restores; do it before disconnecting, as walking observes shadow roots
      observer.disconnect();
      listening.abort();
      CSS.highlights.delete('biscuits-swap');
    },
    { signal: listening.signal },
  );
  refresh().then(() => {
    // ponytail: attachShadow() fires no mutation, so sweep a few times; a shadow root attached to
    // an existing element after 8s is missed until that element's subtree changes.
    for (const ms of [1000, 3000, 8000]) setTimeout(() => mode !== 'off' && walkAll(), ms);
  });
})();
