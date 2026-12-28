const WHEN = { both: 'Both ways', gb: 'To British only', us: 'To American only' };
const swaps = Biscuits.listSwaps(BiscuitsSpelling, BiscuitsVocab);
const rows = swaps.map(({ american, british, direction }) => {
  const tr = document.createElement('tr');
  for (const text of [american, british, WHEN[direction]]) tr.insertCell().textContent = text;
  return tr;
});
document.getElementById('rows').append(...rows);

const query = document.getElementById('query');
function filter() {
  const q = query.value.trim().toLowerCase();
  let shown = 0;
  swaps.forEach(({ american, british }, i) => {
    rows[i].hidden = !(american.includes(q) || british.includes(q));
    if (!rows[i].hidden) shown++;
  });
  document.getElementById('count').textContent = `${shown} of ${swaps.length} swaps`;
}
query.addEventListener('input', filter);
filter();
