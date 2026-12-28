const { ALL, parseSite, pattern, grant, load, has, addSite, removeSites, editSite, pickOnly, declined, shows } = BiscuitsSites;
let state; // kept current so clicks can call permissions.request without awaiting first
let editing; // { list, site, had } of the entry whose address is being changed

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
    const open = ul.querySelector('li[data-editing]'); // kept, with what was typed in it
    const items = await Promise.all(
      state[list].map(async (site) => {
        if (editing?.list === list && editing.site === site) return open?.dataset.editing === site ? open : editor(site);
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = site;
        li.append(name);
        const had = list === 'picked' && (await has(pattern(site)));
        if (list === 'picked' && siteMode === 'pick' && !had) {
          name.textContent += ' (no access)';
          li.append(button('Allow', `Allow access to ${site}`, () => add(section, site)));
        }
        li.append(
          button('Edit', `Edit ${site}`, () => edit({ list, site, had })),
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
  form.append(
    input,
    save,
    button('Cancel', `Cancel editing ${site}`, () => edit(null)),
  );
  form.addEventListener('keydown', (event) => event.key === 'Escape' && edit(null));
  li.append(form);
  return li;
}

// Opens the editor on `next`, or closes it (null). Only one is open at a time.
async function edit(next) {
  const last = editing;
  editing = next;
  for (const err of document.querySelectorAll('[data-list] .err')) err.textContent = '';
  await render();
  const { list, site } = next ?? last;
  const section = document.querySelector(`[data-list=${list}]`);
  focus(section, next ? `New address for ${site}` : `Edit ${site}`);
}

async function save(section, to) {
  const { list, site: from, had } = editing;
  if (!(await editSite(state, list, from, to, had))) {
    section.querySelector('.err').textContent = `Access to ${to} wasn’t allowed, so ${from} is unchanged.`;
    return;
  }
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
  if (!site) return (section.querySelector('.err').textContent = 'Enter a site like example.com');
  if (event.target.closest('li')) return save(section, site);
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
