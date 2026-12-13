import { ack, fetchIncidents } from './api.js';

const find = name => document.querySelector(`[data-testid="${name}"]`);
const list = find('incident-list');
const errors = document.querySelector('[role="alert"]');
const dateFormat = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
});
const acknowledged = new Set();
const pending = new Set();
let incidents = [];
let loading = false;
let firstLoad = true;
const arrivals = new Map();
const bar = find('new-bar');
function showCount() {
  bar.hidden = arrivals.size === 0;
  bar.textContent = arrivals.size + ' new';
}
bar.onclick = () => {
  incidents = [...arrivals.values(), ...incidents].sort((a,b) => Date.parse(b.openedAt)-Date.parse(a.openedAt));
  arrivals.clear();
  showCount();
  render();
};

function element(tag, text, cls) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function render() {
  const activeId = document.activeElement?.closest('[data-id]')?.dataset.id;
  const rows = incidents.map(i => {
    const row = element('li', '', 'row');
    row.classList.add(i.severity);
    row.dataset.testid = 'incident-row';
    row.dataset.id = i.id;
    const time = element('time', dateFormat.format(new Date(i.openedAt)));
    time.dateTime = i.openedAt;
    row.append(element('span', i.id, 'id'), element('span', i.severity, 'sev'),
      element('span', [i.service,i.region,i.summary].join(' · '), 'what'), time);
    if (acknowledged.has(i.id) || i.ackedAt) {
      const mark = element('span', 'Acked');
      mark.dataset.testid = 'acked';
      row.append(mark);
    } else {
      const button = element('button', 'Ack');
      button.dataset.testid = 'ack';
      button.disabled = pending.has(i.id);
      button.setAttribute('aria-label', 'Acknowledge '+i.id);
      button.onclick = async () => {
        pending.add(i.id);
        button.disabled = true;
        try {
          await ack(i.id);
          acknowledged.add(i.id);
          errors.textContent = '';
        } catch {
          errors.textContent = 'Acknowledgment failed. Try again.';
        } finally {
          pending.delete(i.id);
          render();
        }
      };
      row.append(button);
    }
    return row;
  });
  list.replaceChildren(...rows);
  if (activeId) rows.find(row => row.dataset.id === activeId)?.querySelector('button')?.focus();
  find('empty').hidden = rows.length !== 0;
}

async function refresh() {
  if (loading) return;
  loading = true;
  try {
    const page = await fetchIncidents();
    if (firstLoad || !page.incidents.length || !incidents.length) {
      incidents = page.incidents.slice().sort((a,b) => Date.parse(b.openedAt)-Date.parse(a.openedAt));
      arrivals.clear();
      firstLoad = false;
      render();
    } else {
      const visible = new Set(incidents.map(i => i.id));
      for (const incident of page.incidents) {
        if (!visible.has(incident.id)) arrivals.set(incident.id, incident);
      }
    }
    showCount();
    find('loader')?.remove();
    if (errors.textContent.startsWith('Refresh failed')) errors.textContent = '';
  } catch {
    errors.textContent = 'Refresh failed. Retrying in two seconds.';
  } finally {
    loading = false;
  }
}
refresh();
setInterval(refresh, 2000);
