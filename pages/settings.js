const { ALL, BROWSER, parseSite, pattern, grant, load, has, addSite, removeSites, editSite, pickOnly, declined, shows } = BiscuitsSites;
for (const el of document.querySelectorAll('.browser')) el.textContent = BROWSER;
let state; // kept current so clicks can call permissions.request without awaiting first
let editing; // { list, site } of the entry whose address is being changed

const check = (name, value) => {
  const input = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
};

async function render() {
  state = await load();
  check('siteMode', state.siteMode);
  check('mode', state.mode);
  for (const name of ['underline', 'hover']) document.querySelector(`input[name=${name}]`).checked = state[name];
  const { siteMode } = state;
  document.getElementById('setup').hidden = !!siteMode;
  document.querySelector('[name=siteMode]').closest('fieldset').disabled = !siteMode;
  document.getElementById('revoked').hidden = siteMode !== 'except' || (await has(ALL));
  for (const section of document.querySelectorAll('[data-list]')) {
    const list = section.dataset.list;
    const ul = section.querySelector('ul');
    if (editing?.list === list && !state[list].includes(editing.site)) editing = undefined; // removed elsewhere
    const open = ul.querySelector('li[data-editing]'); // kept, with what was typed in it
    const items = await Promise.all(
      state[list].map(async (site) => {
        if (editing?.list === list && editing.site === site) return open?.dataset.editing === site ? open : editor(site);
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = site;
        li.append(name);
        if (list === 'picked' && siteMode === 'pick' && !(await has(pattern(site)))) {
          name.textContent += ' (no access)';
          li.append(button('Allow', `Allow access to ${site}`, () => add(section, site)));
        }
        li.append(
          button('Edit', `Edit ${site}`, () => edit({ list, site })),
          button('Remove', `Remove ${site}`, () => removeSites(state, list, [site])),
        );
        return li;
      }),
    );
    // Rebuilding drops keyboard focus: put it back on the same control, or the list's input if it went.
    const focused = ul.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    ul.replaceChildren(...items);
    if (focused) focus(section, focused);
  }
}

const focus = (section, label) =>
  (
    [...section.querySelectorAll('ul [aria-label]')].find((e) => e.getAttribute('aria-label') === label) ??
    section.querySelector('input[placeholder]')
  ).focus();

function editor(site) {
  const li = document.createElement('li');
  li.dataset.editing = site;
  const form = document.createElement('form');
  form.noValidate = true;
  const input = document.createElement('input');
  input.type = 'text';
  input.value = site;
  input.setAttribute('aria-label', `New address for ${site}`);
  const save = button('Save', `Save ${site}`);
  save.type = 'submit';
  input.setAttribute('aria-describedby', 'editError');
  form.append(
    input,
    save,
    button('Cancel', `Cancel editing ${site}`, () => edit(null)),
  );
  const error = Object.assign(document.createElement('p'), { id: 'editError', className: 'err' });
  error.setAttribute('role', 'alert');
  form.addEventListener('keydown', (event) => event.key === 'Escape' && edit(null));
  li.append(form, error);
  return li;
}

// Opens the editor on `next`, or closes it (null). Only one is open at a time.
async function edit(next) {
  const last = editing;
  if (!next && !last) return; // already closed
  editing = next;
  for (const err of document.querySelectorAll('[data-list] .err')) err.textContent = '';
  await render();
  const { list, site } = next ?? last;
  const section = document.querySelector(`[data-list=${list}]`);
  focus(section, next ? `New address for ${site}` : `Edit ${site}`);
}

// Says what is wrong with the typed address, next to it.
function reject(input, message) {
  input.setAttribute('aria-invalid', 'true');
  input.closest('li').querySelector('.err').textContent = message;
}

async function save(section, input, to) {
  const { list, site: from } = editing;
  if (!(await editSite(state, list, from, to))) return reject(input, declined(to, false, from));
  await edit(null);
  focus(section, `Edit ${to}`);
}

function button(text, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

async function add(section, site) {
  const ok = await addSite(state, section.dataset.list, site);
  section.querySelector('.err').textContent = ok ? '' : declined(site, state[section.dataset.list].includes(site));
  if (ok) render();
  return ok;
}

document.addEventListener('submit', async (event) => {
  event.preventDefault();
  const section = event.target.closest('[data-list]');
  const input = event.target.querySelector('input');
  const site = parseSite(input.value);
  const invalid = 'Enter a site like example.com';
  const row = event.target.closest('li');
  if (row) {
    row.querySelector('.err').textContent = ''; // so the same message is announced again
    return site ? save(section, input, site) : reject(input, invalid);
  }
  if (!site) return (section.querySelector('.err').textContent = invalid);
  if (await add(section, site)) input.value = '';
});

document.addEventListener('change', async ({ target }) => {
  if (target.type === 'checkbox') return chrome.storage.local.set({ [target.name]: target.checked });
  if (target.name === 'mode') return chrome.storage.local.set({ mode: target.value });
  if (target.name === 'theme') {
    localStorage.theme = target.value;
    document.documentElement.style.colorScheme = target.value || 'light dark';
    return;
  }
  if (target.name !== 'siteMode') return;
  const error = document.getElementById('modeError');
  error.textContent = '';
  if (target.value === 'except') {
    if (!(await grant([ALL], { siteMode: 'except' }))) {
      error.textContent = 'Access to all sites wasn’t allowed, so Biscuits still runs only on the sites you pick.';
      render();
    }
    return;
  }
  if (!(await pickOnly({ siteMode: 'pick' }, state.picked))) {
    error.textContent = 'Access to your sites wasn’t allowed. Use Allow next to each one.';
  }
  render();
});

document.getElementById('allowAll').addEventListener('click', () => grant([ALL], {}).then(render));
chrome.storage.onChanged.addListener((changes) => shows(changes) && render());
chrome.permissions.onAdded.addListener(render);
chrome.permissions.onRemoved.addListener(render);
check('theme', localStorage.theme || '');
render();
