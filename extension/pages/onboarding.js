const { ALL, BROWSER, grant, load, pickOnly } = BiscuitsSites;
const dictionaries = Biscuits.buildDictionary(BiscuitsSpelling, BiscuitsVocab);
const form = document.getElementById('form');
for (const el of document.querySelectorAll('.browser')) el.textContent = BROWSER;
const samples = [...document.querySelectorAll('[data-swap]')].map((el) => [el, el.textContent]);

// The sample is written in American; for "American" it is swapped back from the British version.
function preview(mode) {
  for (const [el, american] of samples) {
    const source = mode === 'gb' ? american : Biscuits.swapText(american, dictionaries.gb).text;
    const { text, swaps } = Biscuits.swapText(source, dictionaries[mode]);
    const parts = [];
    let done = 0;
    for (const { start, end, original } of swaps) {
      const mark = document.createElement('span');
      mark.className = 'sw';
      mark.title = `Originally: ${original}`;
      mark.textContent = text.slice(start, end);
      parts.push(text.slice(done, start), mark);
      done = end;
    }
    el.replaceChildren(...parts, text.slice(done));
  }
}

// Each pair is one the dictionary really swaps that way; "lift" is ambiguous, so it is never swapped back.
const EXAMPLES = {
  gb: ['cookies → biscuits', 'eggplant → aubergine', 'elevator → lift'],
  us: ['biscuits → cookies', 'aubergine → eggplant', 'lorry → truck'],
};

function showExamples(mode) {
  const items = EXAMPLES[mode].map((text) => Object.assign(document.createElement('li'), { textContent: text }));
  document.querySelector('#examples ul').replaceChildren(...items);
  document.getElementById('examples').hidden = false;
}

form.addEventListener('change', ({ target }) => {
  if (target.name === 'mode') {
    preview(target.value);
    showExamples(target.value);
  }
  document.getElementById('go').disabled = !(form.elements.siteMode.value && form.elements.mode.value);
});

let picked = []; // read ahead: awaiting in the submit handler would lose the user gesture
load().then((state) => (picked = state.picked));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const siteMode = form.elements.siteMode.value;
  const set = { siteMode, mode: form.elements.mode.value };
  if (siteMode === 'pick') await pickOnly(set, picked);
  else if (!(await grant([ALL], set))) {
    document.getElementById('error').textContent =
      `${BROWSER} wasn’t allowed to give access to all sites, so nothing is running. Try again, or choose “Only sites I pick”.`;
  }
});

async function render() {
  const { siteMode } = await load();
  if (!siteMode) return;
  form.hidden = true;
  document.getElementById('done').hidden = false;
  document.getElementById('next').textContent =
    siteMode === 'pick'
      ? 'Open a site you want swapped, click the Biscuits icon in the toolbar and press “Add this site”.'
      : 'Biscuits is running. To leave a site alone, click the Biscuits icon there and press “Exclude this site”.';
  document.querySelector('#done h2').focus();
}
chrome.storage.onChanged.addListener((changes) => changes.siteMode && render());
render();
