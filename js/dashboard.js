import { requireSession, getData, logout, batches as batchesApi, loans as loansApi } from './api.js?v=4';
import { monthTotal, contributions, contributionBreakdown } from './balances.js?v=4';
import { inr, fmtDay, fmtDMY, esc } from './format.js?v=4';
import { initPush } from './push.js?v=4';
import { initExpenseModal, openAddExpense } from './add-expense.js?v=4';
import { activeBatch, deathsFor, dueLabel, kindLabel, todayStr, loanRaised, loanUsed, feedIsLow, feedConfigured, feedDaysLeft, feedReorderDate, projectedStock } from './farm.js?v=4';
import { CATEGORIES, DEFAULT_PIE, pieSegments, donutSVG, categoryBreakdown } from './categories.js?v=4';
import { openForm } from './modal.js?v=4';

function getSelectedCats() {
  try {
    const s = localStorage.getItem('rv_pie_cats_v1');
    if (s) return JSON.parse(s);
  } catch {
    /* ignore */
  }
  return DEFAULT_PIE.slice();
}
function setSelectedCats(arr) {
  try {
    localStorage.setItem('rv_pie_cats_v1', JSON.stringify(arr));
  } catch {
    /* ignore */
  }
}

// Dismiss the pie tooltip on any tap that isn't on a slice (slice clicks call
// stopPropagation, so they never reach here).
document.addEventListener('click', () => {
  const t = document.querySelector('.rv-pie-tip');
  if (t) t.hidden = true;
});

const els = {
  monthLabel: document.getElementById('month-label'),
  monthTotal: document.getElementById('month-total'),
  allTime: document.getElementById('alltime-total'),
  balances: document.getElementById('balances'),
  recent: document.getElementById('recent'),
};

async function render() {
  const data = await getData();

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  els.monthLabel.textContent = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  els.monthTotal.textContent = '₹' + inr(monthTotal(data.expenses, year, month));

  const allTime = (data.expenses || []).reduce((s, e) => s + Number(e.amount), 0);
  if (els.allTime) els.allTime.textContent = '₹' + inr(allTime);

  renderContributions(data);
  renderCategoryPie(data);
  renderFeedWarning(data);
  renderLoan(data);
  renderDashFeed(data);
  renderMortality(data);
  renderUpcoming(data);
  renderRecent(data);
}

function renderDashFeed(data) {
  const card = document.getElementById('dash-feed-card');
  if (!card) return;
  const fs = data.feedState;

  if (!feedConfigured(fs)) {
    card.innerHTML = `
      <div class="rv-section-head mb-1">
        <p class="rv-eyebrow mb-0">Feed</p>
        <a class="rv-link" href="flock.html">Flock →</a>
      </div>
      <p class="rv-muted mb-3">Not set up yet.</p>
      <a class="btn rv-btn-primary rv-btn-sm" href="flock.html">Track feed →</a>`;
    return;
  }

  const stock = Math.round(projectedStock(fs));
  const rate = Number(fs?.daily_rate_kg) || 0;
  const daysLeft = feedDaysLeft(fs);
  const reorderDate = feedReorderDate(fs);
  const low = feedIsLow(fs);

  card.innerHTML = `
    <div class="rv-section-head mb-1">
      <p class="rv-eyebrow mb-0">Feed</p>
      <a class="rv-link" href="flock.html">Flock →</a>
    </div>
    <p class="rv-total rv-total-sm mb-1 ${low ? 'rv-feed-low' : ''}">${stock}<span class="rv-total-unit"> kg left</span></p>
    ${
      rate > 0 && daysLeft != null
        ? `<p class="rv-muted mb-0">~${Math.floor(daysLeft)} days · reorder by ${esc(fmtDMY(reorderDate))}</p>`
        : `<p class="rv-muted mb-0"><a class="rv-link" href="flock.html">set a daily rate</a></p>`
    }
    ${low ? `<p class="rv-feed-low mb-0 mt-1">🌾 Running low</p>` : ''}`;
}

function renderFeedWarning(data) {
  const el = document.getElementById('feed-warning');
  if (!el) return;
  if (!feedIsLow(data.feedState)) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const left = Math.round(projectedStock(data.feedState));
  el.hidden = false;
  el.innerHTML = `🌾 <strong>Feed running low</strong> — about ${left} kg left. <a class="rv-link" href="flock.html">Buy feed →</a>`;
}

function renderCategoryPie(data) {
  const body = document.getElementById('category-body');
  if (!body) return;
  const selected = getSelectedCats();

  const menu = document.getElementById('pie-cats-menu');
  if (menu) {
    menu.innerHTML = CATEGORIES.map((c) => {
      const checked = selected.includes(c.name) ? 'checked' : '';
      return `<label class="dropdown-item rv-month-item">
        <input type="checkbox" class="form-check-input" value="${esc(c.name)}" ${checked} />
        <span>${c.icon} ${esc(c.name)}</span>
      </label>`;
    }).join('');
    menu.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.onchange = () => {
        setSelectedCats([...menu.querySelectorAll('input:checked')].map((x) => x.value));
        renderCategoryPie(data);
      };
    });
  }

  const { segs, grand } = pieSegments(data.expenses, selected);
  if (grand <= 0) {
    body.innerHTML = `<p class="rv-muted mb-0">No spending yet.</p>`;
    return;
  }
  if (segs.length === 0) {
    body.innerHTML = `<p class="rv-muted mb-0">No spend in the chosen categories — pick some from Customize.</p>`;
    return;
  }

  const legend = segs
    .map(
      (s) => `<li class="rv-legend-row">
        <span class="rv-legend-dot" style="background:${s.color}"></span>
        <span class="rv-legend-name">${s.icon ? s.icon + ' ' : ''}${esc(s.label)}</span>
        <span class="rv-num rv-legend-amt">₹${inr(s.value)}</span>
        <span class="rv-legend-pct">${Math.round((s.value / grand) * 100)}%</span>
      </li>`
    )
    .join('');

  body.innerHTML = `
    <div class="rv-pie-wrap" role="button" tabindex="0" title="See full breakdown">
      <div class="rv-donut-wrap">
        ${donutSVG(segs)}
        <div class="rv-donut-center">
          <span class="rv-donut-total">₹${inr(grand)}</span>
          <span class="rv-donut-label">total</span>
        </div>
      </div>
      <ul class="rv-legend">${legend}</ul>
    </div>
    <div class="rv-pie-tip" hidden></div>`;

  const open = () => openCategoryDetail(data);
  const wrap = body.querySelector('.rv-pie-wrap');
  wrap.addEventListener('click', open);
  wrap.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      open();
    }
  });

  // Hover tooltip on each pie slice.
  const tip = body.querySelector('.rv-pie-tip');
  const showTip = (seg, ev) => {
    const s = segs[Number(seg.dataset.i)];
    if (!s) return;
    const pct = Math.round((s.value / grand) * 100);
    tip.innerHTML = `${s.icon ? s.icon + ' ' : ''}<strong>${esc(s.label)}</strong><span class="rv-pie-tip-amt">₹${inr(s.value)} · ${pct}%</span>`;
    tip.hidden = false;
    const pad = 14;
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + tip.offsetWidth > window.innerWidth - 8) x = ev.clientX - tip.offsetWidth - pad;
    if (y + tip.offsetHeight > window.innerHeight - 8) y = ev.clientY - tip.offsetHeight - pad;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  };
  // Desktop hover: the dim is CSS; here we show the tooltip at the cursor.
  body.querySelectorAll('.rv-donut-seg').forEach((seg) => {
    seg.addEventListener('mouseenter', (ev) => showTip(seg, ev));
    seg.addEventListener('mousemove', (ev) => showTip(seg, ev));
    seg.addEventListener('mouseleave', () => {
      tip.hidden = true;
    });
  });

  // Tap anywhere on the donut disc → show that slice's total. We find the slice
  // by the tap's ANGLE (not which pixel it hit), so a fat finger on the thin
  // ring still works on a phone. A tap outside the disc (legend, corners, empty
  // card) falls through to the wrap handler, which opens the full breakdown.
  const svgEl = body.querySelector('.rv-donut');
  if (svgEl) {
    const segTotal = segs.reduce((s, x) => s + x.value, 0) || 1;
    svgEl.addEventListener('click', (ev) => {
      const rect = svgEl.getBoundingClientRect();
      const dx = ev.clientX - (rect.left + rect.width / 2);
      const dy = ev.clientY - (rect.top + rect.height / 2);
      if (Math.hypot(dx, dy) > rect.width / 2) return; // outside disc → open detail
      ev.stopPropagation();
      let ang = Math.atan2(dx, -dy); // 0 at 12 o'clock, increasing clockwise
      if (ang < 0) ang += Math.PI * 2;
      const frac = ang / (Math.PI * 2);
      let acc = 0;
      let idx = segs.length - 1;
      for (let i = 0; i < segs.length; i++) {
        const f = segs[i].value / segTotal;
        if (frac < acc + f) {
          idx = i;
          break;
        }
        acc += f;
      }
      const seg = svgEl.querySelector(`.rv-donut-seg[data-i="${idx}"]`);
      if (seg) showTip(seg, ev);
    });
  }
}

function openCategoryDetail(data) {
  ensureDetailModal();
  const rows = categoryBreakdown(data.expenses);
  const grand = rows.reduce((s, r) => s + r.amount, 0) || 1;
  const mock = new URLSearchParams(location.search).has('mock') ? '&mock=1' : '';
  const itemsHTML = rows
    .map(
      (r) => `<li class="rv-row rv-cat-link" data-cat="${esc(r.name)}" role="button" tabindex="0" title="See ${esc(r.name)} bills in the ledger">
        <div class="rv-cat-detail-left">
          <span class="rv-legend-dot" style="background:${r.color}"></span>
          <div class="rv-cat-detail-main">
            <p class="rv-row-title mb-0">${r.icon} ${esc(r.name)}</p>
            <div class="rv-cat-bar"><span style="width:${Math.max(2, r.pct)}%;background:${r.color}"></span></div>
          </div>
        </div>
        <span class="rv-cat-right"><span class="rv-num">₹${inr(r.amount)} · ${Math.round(r.pct)}%</span><span class="rv-chevron">›</span></span>
      </li>`
    )
    .join('');
  detailEl.querySelector('#rvDetailTitle').textContent = 'Spending by category';
  detailEl.querySelector('#rvDetailBody').innerHTML = `
    <div class="rv-detail-net">₹${inr(grand)}</div>
    <p class="rv-detail-formula">Total spent to date. Tap a category to see its bills in the ledger.</p>
    <ul class="rv-card rv-list">${itemsHTML}</ul>`;

  const go = (cat) => {
    location.href = 'ledger.html?category=' + encodeURIComponent(cat) + mock;
  };
  detailEl.querySelectorAll('[data-cat]').forEach((li) => {
    li.addEventListener('click', () => go(li.dataset.cat));
    li.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        go(li.dataset.cat);
      }
    });
  });

  detailModal.show();
}

function renderMortality(data) {
  const card = document.getElementById('mortality-card');
  if (!card) return;
  const batch = activeBatch(data.batches);

  if (!batch) {
    card.innerHTML = `
      <p class="rv-eyebrow mb-2">Mortality</p>
      <p class="rv-muted mb-3">No batch yet — start one to track mortality.</p>
      <a class="btn rv-btn-primary rv-btn-sm" href="flock.html">Start a batch →</a>`;
    return;
  }

  const deaths = deathsFor(batch.id, data.mortality);
  const count = batch.bird_count;
  const alive = count != null ? Math.max(0, count - deaths) : null;

  card.innerHTML = `
    <div class="rv-section-head mb-1">
      <p class="rv-eyebrow mb-0">Mortality</p>
      <a class="rv-link" href="flock.html">Flock →</a>
    </div>
    <div class="rv-batch-name">
      <span>${esc(batch.name)}</span>
      <button type="button" class="rv-icon-btn" id="edit-batch-name" title="Rename batch" aria-label="Rename batch">✎</button>
    </div>
    <p class="rv-total rv-total-sm mb-1">${deaths}<span class="rv-total-unit"> died</span></p>
    ${
      alive != null
        ? `<p class="rv-muted mb-0">${alive} alive · of ${count}</p>`
        : `<p class="rv-muted mb-0">till date · <a class="rv-link" href="flock.html">set a bird count</a></p>`
    }`;

  card.querySelector('#edit-batch-name')?.addEventListener('click', () => {
    openForm({
      title: 'Rename batch',
      fields: [{ name: 'name', label: 'Batch name', value: batch.name, required: true }],
      onSubmit: async (v) => {
        if (!v.name.trim()) throw new Error('Name is required.');
        await batchesApi.update({ id: batch.id, name: v.name.trim() });
        await render();
      },
    });
  });
}

function renderUpcoming(data) {
  const box = document.getElementById('upcoming');
  if (!box) return;
  const today = todayStr();
  const upcoming = (data.reminders || [])
    .filter((r) => !r.done && r.due_date >= today)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 5);

  if (upcoming.length === 0) {
    box.innerHTML = `<p class="rv-muted mb-0">Nothing scheduled. <a class="rv-link" href="reminders.html">Add one →</a></p>`;
    return;
  }

  box.innerHTML =
    `<ul class="rv-list-plain mb-0">` +
    upcoming
      .map(
        (r) => `
      <li class="rv-upcoming-row">
        <div>
          <p class="rv-row-title mb-0">${esc(r.title)}</p>
          <p class="rv-row-sub mb-0">${esc(fmtDay(r.due_date))} · ${esc(dueLabel(r.due_date))}</p>
        </div>
        <span class="rv-kind rv-kind-${esc(r.kind || 'reminder')}">${esc(kindLabel(r.kind))}</span>
      </li>`
      )
      .join('') +
    `</ul>`;
}

function renderContributions(data) {
  const all = contributions(data.expenses, data.people, data.repayments);
  const peopleById = new Map((data.people || []).map((p) => [p.id, p]));

  // Active members shown by name; ex-members (is_active = false) pooled as
  // "Ex spendings" — RV still owes that money, it's just not an active founder.
  const active = [];
  let exTotal = 0;
  for (const b of all) {
    if (b.contributed <= 0.5) continue;
    const p = peopleById.get(b.id);
    if (p && p.is_active === false) exTotal += b.contributed;
    else active.push(b);
  }
  active.sort((a, b) => b.contributed - a.contributed);

  if (active.length === 0 && exTotal <= 0.5) {
    els.balances.innerHTML = `<p class="rv-muted mb-0">No contributions yet.</p>`;
    return;
  }

  let html = active
    .map(
      (b) => `<li class="rv-balance-row rv-balance-click" data-person="${esc(b.id)}" role="button" tabindex="0" title="See the bills behind this">
        <span>${esc(b.name)}<span class="rv-chevron">›</span></span>
        <span class="rv-num rv-owed">₹${inr(b.contributed)}</span>
      </li>`
    )
    .join('');
  if (exTotal > 0.5) {
    html += `<li class="rv-balance-row rv-ex-row" title="Spending from past members, still owed">
        <span>Ex spendings</span>
        <span class="rv-num rv-owed">₹${inr(exTotal)}</span>
      </li>`;
  }
  els.balances.innerHTML = `<ul class="rv-list-plain mb-0">${html}</ul>`;

  els.balances.querySelectorAll('[data-person]').forEach((li) => {
    const open = () => openPersonDetail(li.dataset.person, data);
    li.addEventListener('click', open);
    li.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        open();
      }
    });
  });
}

function renderLoan(data) {
  const card = document.getElementById('loan-card');
  if (!card) return;
  const raised = loanRaised(data.loans);
  const used = loanUsed(data.expenses);
  const remaining = raised - used;

  if (raised <= 0 && used <= 0) {
    card.innerHTML = `
      <div class="rv-section-head mb-1"><p class="rv-eyebrow mb-0">Loan</p></div>
      <p class="rv-muted mb-3">No loan recorded yet.</p>
      <button class="btn rv-btn-primary rv-btn-sm" id="add-loan" type="button">+ Add loan</button>`;
    card.querySelector('#add-loan').onclick = () => openLoanForm(null);
    return;
  }

  card.innerHTML = `
    <div class="rv-section-head mb-1">
      <p class="rv-eyebrow mb-0">Loan</p>
      <button class="rv-linkbtn" id="add-loan" type="button">+ Add</button>
    </div>
    <p class="rv-total rv-total-sm mb-1">₹${inr(remaining)}<span class="rv-total-unit"> left</span></p>
    <p class="rv-muted mb-2">₹${inr(used)} used · of ₹${inr(raised)} raised</p>
    <button class="rv-linkbtn" id="loan-detail" type="button">Where it's used →</button>`;
  card.querySelector('#add-loan').onclick = () => openLoanForm(null);
  card.querySelector('#loan-detail').onclick = () => openLoanDetail(data);
}

function openLoanForm(loan) {
  openForm({
    title: loan ? 'Edit loan' : 'Add loan',
    submitLabel: loan ? 'Save' : 'Add loan',
    fields: [
      { name: 'amount', label: 'Loan amount (₹)', type: 'number', min: 1, value: loan?.amount ?? '', required: true, placeholder: 'e.g. 50000' },
      { name: 'raised_on', label: 'Date raised', type: 'date', value: loan?.raised_on || todayStr() },
      { name: 'source', label: 'Source (optional)', value: loan?.source || '', placeholder: 'e.g. Bank / family' },
    ],
    onSubmit: async (v) => {
      if (!v.amount || Number(v.amount) <= 0) throw new Error('Enter a loan amount.');
      const payload = { amount: v.amount, raised_on: v.raised_on, source: v.source };
      if (loan) await loansApi.update({ id: loan.id, ...payload });
      else await loansApi.create(payload);
      await render();
    },
  });
}

function openLoanDetail(data) {
  ensureDetailModal();
  const raised = loanRaised(data.loans);
  const used = loanUsed(data.expenses);
  const remaining = raised - used;

  const usedExpenses = (data.expenses || [])
    .filter((e) => e.from_loan)
    .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  const loanEntries = (data.loans || [])
    .slice()
    .sort((a, b) => String(b.raised_on || '').localeCompare(String(a.raised_on || '')));

  const usedHTML = usedExpenses
    .map((e) => detailLine(e.name, fmtDay(e.expense_date), '₹' + inr(e.amount)))
    .join('');
  const raisedHTML = loanEntries
    .map(
      (l) => `<li class="rv-row-block">
        <div class="rv-row-line">
          <p class="rv-row-title mb-0">${esc(l.source || 'Loan')}</p>
          <span class="rv-num">₹${inr(l.amount)}</span>
        </div>
        <p class="rv-row-sub mb-0 mt-1">${esc(fmtDay(l.raised_on))}</p>
        <div class="rv-row-actions">
          <button class="rv-chip" data-loan-edit="${esc(l.id)}" type="button">Edit</button>
          <button class="rv-chip rv-chip-danger" data-loan-del="${esc(l.id)}" type="button">Delete</button>
        </div>
      </li>`
    )
    .join('');

  detailEl.querySelector('#rvDetailTitle').textContent = 'Loan';
  detailEl.querySelector('#rvDetailBody').innerHTML = `
    <div class="rv-detail-net rv-owed">₹${inr(remaining)} left</div>
    <p class="rv-detail-formula">₹${inr(used)} used of ₹${inr(raised)} raised.</p>
    ${detailSection('Where it was used', usedHTML, 'No loan-funded bills yet.')}
    ${detailSection('Loans raised', raisedHTML, 'No loans recorded.')}
  `;

  detailEl.querySelectorAll('[data-loan-edit]').forEach((btn) => {
    btn.onclick = () => {
      detailModal.hide();
      openLoanForm(loanEntries.find((l) => l.id === btn.dataset.loanEdit));
    };
  });
  detailEl.querySelectorAll('[data-loan-del]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('Delete this loan entry?')) return;
      await loansApi.remove(btn.dataset.loanDel);
      detailModal.hide();
      await render();
    };
  });

  detailModal.show();
}

function renderRecent(data) {
  const recent = (data.expenses || []).slice(0, 5);
  if (recent.length === 0) {
    els.recent.innerHTML = `<li class="rv-row rv-muted">No expenses logged yet.</li>`;
    return;
  }
  els.recent.innerHTML = recent
    .map(
      (e) => `
      <li class="rv-row">
        <div>
          <p class="rv-row-title mb-0">${esc(e.name)}</p>
          <p class="rv-row-sub mb-0">${fmtDay(e.expense_date)}${e.from_loan ? ' · loan' : e.settled ? '' : ' · deferred'}</p>
        </div>
        <span class="rv-num">₹${inr(e.amount)}</span>
      </li>`
    )
    .join('');
}

// ---- Person balance detail modal ----
let detailEl = null;
let detailModal = null;

function ensureDetailModal() {
  if (detailEl) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal fade" id="rvDetailModal" tabindex="-1" aria-hidden="true" aria-labelledby="rvDetailTitle">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content rv-modal">
        <div class="modal-header">
          <h2 class="modal-title h5" id="rvDetailTitle">Balance</h2>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body" id="rvDetailBody"></div>
      </div>
    </div>
  </div>`.trim();
  detailEl = wrap.firstElementChild;
  document.body.appendChild(detailEl);
  detailModal = new window.bootstrap.Modal(detailEl);
}

function detailSection(title, itemsHTML, emptyMsg) {
  const body = itemsHTML
    ? `<ul class="rv-card rv-list">${itemsHTML}</ul>`
    : `<p class="rv-muted mb-0">${esc(emptyMsg)}</p>`;
  return `<p class="rv-eyebrow mt-3 mb-2">${esc(title)}</p>${body}`;
}

function detailLine(title, sub, amount) {
  return `<li class="rv-row">
    <div><p class="rv-row-title mb-0">${esc(title)}</p><p class="rv-row-sub mb-0">${esc(sub)}</p></div>
    <span class="rv-num">${esc(amount)}</span>
  </li>`;
}

function openPersonDetail(personId, data) {
  ensureDetailModal();
  const person = (data.people || []).find((p) => p.id === personId);
  const b = contributionBreakdown(personId, data.expenses, data.repayments);

  const itemsHTML = b.items
    .map((it) => {
      let sub = fmtDay(it.date) + (it.settled ? ' · settled' : ' · deferred');
      if (!it.isPayer) sub += ' · their share';
      return detailLine(it.name, sub, '₹' + inr(it.amount));
    })
    .join('');

  detailEl.querySelector('#rvDetailTitle').textContent = person ? person.name : 'Contribution';
  detailEl.querySelector('#rvDetailBody').innerHTML = `
    <div class="rv-detail-net rv-owed">RV owes ₹${inr(b.total)}</div>
    <p class="rv-detail-formula">${esc(person ? person.name : 'This person')}'s total put into RV — repaid first from profit.</p>
    ${detailSection('Bills they paid into', itemsHTML, 'No contributions yet.')}
  `;

  detailModal.show();
}

function wireChrome() {
  document.getElementById('logout-btn')?.addEventListener('click', logout);
  initPush(document.getElementById('notif-btn'));
  document.querySelectorAll('[data-action="add"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const data = await getData();
      openAddExpense(data);
    })
  );
}

(async function main() {
  await requireSession();
  wireChrome();
  initExpenseModal(render); // re-render after a save
  try {
    await render();
  } catch (err) {
    els.recent.innerHTML = `<li class="rv-row rv-error-text">${esc(err.message)}</li>`;
  }
})();
