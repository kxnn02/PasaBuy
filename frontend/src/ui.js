import { fromStroops, shortAddr, getStatusKey, EXPLORER } from './utils.js';
import { getNote } from './storage.js';

// ═══ TOASTS ═══

export function toast(msg, type = 'info', txHash = null) {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
  const link = txHash
    ? `<br><a style="color:var(--accent);font-size:0.75rem" href="${EXPLORER}/tx/${txHash}" target="_blank" rel="noopener">View on Explorer</a>`
    : '';
  el.innerHTML = `<span class="toast-icon">${icon}</span><span>${msg}${link}</span>`;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => {
    el.classList.add('toast-leaving');
    setTimeout(() => el.remove(), 200);
  }, 5000);
}

// ═══ CONFIRM MODAL ═══

export function confirmModal(icon, title, body) {
  return new Promise(resolve => {
    const overlay = document.getElementById('modal-overlay');
    document.getElementById('modal-icon').textContent = icon;
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').textContent = body;
    overlay.classList.add('open');

    function cleanup() { overlay.classList.remove('open'); off(); }
    function off() {
      document.getElementById('modal-confirm').removeEventListener('click', yes);
      document.getElementById('modal-cancel').removeEventListener('click', no);
    }
    function yes() { cleanup(); resolve(true); }
    function no() { cleanup(); resolve(false); }

    document.getElementById('modal-confirm').addEventListener('click', yes);
    document.getElementById('modal-cancel').addEventListener('click', no);
  });
}

// ═══ BUTTON LOADING ═══

export function setLoading(btn, on, text = 'Working...') {
  if (!btn) return;
  if (on) {
    btn._orig = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span> ${text}`;
    btn.disabled = true;
  } else {
    if (btn._orig) btn.innerHTML = btn._orig;
    btn.disabled = false;
  }
}

// ═══ NEXT ACTION HELPER ═══

function getNextAction(status, role) {
  if (role === 'buyer') {
    if (status === 'Open') return 'Waiting for an agent to accept...';
    if (status === 'Accepted') return 'Agent assigned. Waiting for shipment.';
    if (status === 'Shipped') return 'Item shipped! Confirm delivery to release funds.';
    if (status === 'Disputed') return 'Dispute filed. Waiting for admin resolution.';
  }
  if (role === 'agent') {
    if (status === 'Accepted') return 'You accepted this. Buy the item and mark shipped.';
    if (status === 'Shipped') return 'Waiting for buyer to confirm delivery.';
  }
  return null;
}

// ═══ ORDER CARD RENDERING ═══

export function renderOrderCard(order, role) {
  const status = getStatusKey(order);
  const badge = `badge badge-${status.toLowerCase()}`;
  const amount = order.amount != null ? fromStroops(order.amount) : '0';
  const fee = order.service_fee != null ? fromStroops(order.service_fee) : '0';
  const rawItem = order.item_description;
  const item = typeof rawItem === 'string' ? rawItem
    : (rawItem && typeof rawItem === 'object') ? String(rawItem)
    : rawItem || '-';
  const buyer = order.buyer || '-';
  const agent = order.agent || null;
  const id = Number(order.id);
  const note = getNote(id);
  const nextAction = getNextAction(status, role);

  let actions = '';
  if (role === 'agent') {
    if (status === 'Open') actions = `<button class="btn btn-primary btn-sm" data-action="accept" data-id="${id}">Accept</button>`;
    if (status === 'Accepted') actions = `<button class="btn btn-secondary btn-sm" data-action="ship" data-id="${id}">Mark Shipped</button>`;
  }
  if (role === 'buyer') {
    if (status === 'Shipped') {
      actions = `<button class="btn btn-success btn-sm" data-action="confirm" data-id="${id}">Confirm Delivery</button>
                 <button class="btn btn-danger btn-sm" data-action="dispute" data-id="${id}">Dispute</button>`;
    }
    if (status === 'Accepted') {
      actions = `<button class="btn btn-danger btn-sm" data-action="dispute" data-id="${id}">Dispute</button>`;
    }
  }

  const notePreview = note ? `<div class="order-meta"><span style="color:var(--text-secondary);font-style:italic">${note.substring(0, 50)}${note.length > 50 ? '...' : ''}</span></div>` : '';
  const nextActionHtml = nextAction ? `<div class="order-next-action">${nextAction}</div>` : '';

  return `
    <div class="order-card" data-view-order="${id}">
      <div class="order-top">
        <div>
          <div class="order-id">#${id}</div>
          <div class="order-name">${item}</div>
        </div>
        <div class="order-amount">
          <div class="xlm">${amount} XLM</div>
          <div class="fee">Fee: ${fee} XLM</div>
        </div>
      </div>
      ${notePreview}
      <div class="order-meta">
        <span><span class="label">Buyer</span>${shortAddr(buyer)}</span>
        ${agent ? `<span><span class="label">Agent</span>${shortAddr(agent)}</span>` : ''}
      </div>
      ${nextActionHtml}
      <div class="order-footer">
        <span class="${badge}">${status}</span>
        <div class="order-actions" onclick="event.stopPropagation()">${actions}</div>
      </div>
    </div>`;
}

// ═══ ORDER DETAIL VIEW ═══

export function renderOrderDetail(order, role) {
  const status = getStatusKey(order);
  const amount = order.amount != null ? fromStroops(order.amount) : '0';
  const fee = order.service_fee != null ? fromStroops(order.service_fee) : '0';
  const itemCost = order.amount != null && order.service_fee != null
    ? fromStroops(BigInt(order.amount) - BigInt(order.service_fee))
    : '0';
  const rawItem = order.item_description;
  const item = typeof rawItem === 'string' ? rawItem
    : (rawItem && typeof rawItem === 'object') ? String(rawItem)
    : rawItem || '-';
  const id = Number(order.id);
  const note = getNote(id);

  // Timeline
  const steps = [
    { label: 'Order Created', sub: 'Funds locked in escrow', key: 'Open' },
    { label: 'Agent Accepted', sub: 'Someone committed to buy', key: 'Accepted' },
    { label: 'Item Shipped', sub: 'Agent marked as shipped', key: 'Shipped' },
    { label: 'Delivered', sub: 'Buyer confirmed receipt', key: 'Completed' },
  ];
  const statusOrder = ['Open', 'Accepted', 'Shipped', 'Completed', 'Disputed', 'Resolved'];
  const currentIdx = statusOrder.indexOf(status);
  const isDisputed = status === 'Disputed' || status === 'Resolved';

  const timelineHtml = steps.map((step, i) => {
    let cls = '';
    if (i < currentIdx || status === 'Completed') cls = 'done';
    else if (i === currentIdx && !isDisputed) cls = 'active';
    const icon = cls === 'done' ? '✓' : (i + 1);
    return `
      <div class="timeline-step ${cls}">
        <div class="timeline-dot">${icon}</div>
        <div>
          <div class="timeline-label">${step.label}</div>
          <div class="timeline-sublabel">${step.sub}</div>
        </div>
      </div>`;
  }).join('');

  const disputeTimeline = isDisputed ? `
    <div class="timeline-step ${status === 'Resolved' ? 'done' : 'active'}">
      <div class="timeline-dot" style="border-color:var(--danger);color:var(--danger);background:var(--danger-dim)">!</div>
      <div>
        <div class="timeline-label">${status === 'Disputed' ? 'Dispute Filed' : 'Dispute Resolved'}</div>
        <div class="timeline-sublabel">${status === 'Disputed' ? 'Funds frozen pending admin resolution' : 'Admin resolved the dispute'}</div>
      </div>
    </div>` : '';

  // Actions
  let actions = '';
  if (role === 'buyer') {
    if (status === 'Shipped') {
      actions = `<button class="btn btn-success" data-action="confirm" data-id="${id}">Confirm Delivery & Release Funds</button>
                 <button class="btn btn-danger" data-action="dispute" data-id="${id}">File Dispute</button>`;
    }
    if (status === 'Accepted') {
      actions = `<button class="btn btn-danger" data-action="dispute" data-id="${id}">File Dispute</button>`;
    }
  }
  if (role === 'agent') {
    if (status === 'Open') actions = `<button class="btn btn-primary" data-action="accept" data-id="${id}">Accept This Order</button>`;
    if (status === 'Accepted') actions = `<button class="btn btn-primary" data-action="ship" data-id="${id}">Mark as Shipped</button>`;
  }

  // Notes section
  const notesHtml = note ? `
    <div class="detail-notes">
      <div class="detail-notes-title">Your Notes</div>
      <div class="detail-notes-text">${note}</div>
    </div>` : `
    <div class="detail-notes" style="border-style:dashed">
      <div class="detail-notes-title">No notes saved</div>
      <div class="detail-notes-text" style="color:var(--muted);font-size:0.78rem">You can add notes when creating an order to remember item details.</div>
    </div>`;

  return `
    <div class="detail-card">
      <div class="detail-header">
        <div>
          <div class="detail-title">${item}</div>
          <div class="detail-id">Order #${id}</div>
        </div>
        <span class="badge badge-${status.toLowerCase()}">${status}</span>
      </div>

      <div class="detail-grid">
        <div>
          <div class="detail-field-label">Total Locked</div>
          <div class="detail-field-value accent">${amount} XLM</div>
        </div>
        <div>
          <div class="detail-field-label">Agent Fee</div>
          <div class="detail-field-value">${fee} XLM</div>
        </div>
        <div>
          <div class="detail-field-label">Item Cost</div>
          <div class="detail-field-value">${itemCost} XLM</div>
        </div>
        <div>
          <div class="detail-field-label">Buyer</div>
          <div class="detail-field-value">${shortAddr(order.buyer)}</div>
        </div>
        ${order.agent ? `<div>
          <div class="detail-field-label">Agent</div>
          <div class="detail-field-value">${shortAddr(order.agent)}</div>
        </div>` : ''}
      </div>

      ${notesHtml}

      <div class="timeline">
        ${timelineHtml}
        ${disputeTimeline}
      </div>

      ${actions ? `<div class="detail-actions">${actions}</div>` : ''}

      <div style="margin-top:16px;text-align:center">
        <a href="${EXPLORER}/contract/CA6LHTMGCJFEI7IG3OULVX47MHZ6SZKTGYL6WYAXX6QC2TDYRUP4SSAH" target="_blank" rel="noopener" style="font-size:0.75rem;color:var(--muted)">View contract on Stellar Expert</a>
      </div>
    </div>`;
}

// ═══ EMPTY / LOADING STATES ═══

export function renderEmpty(containerId, title, desc = '') {
  const el = document.getElementById(containerId);
  if (el) el.innerHTML = `
    <div class="empty-state">
      <div class="empty-title">${title}</div>
      ${desc ? `<div class="empty-desc">${desc}</div>` : ''}
    </div>`;
}

export function renderLoading(containerId) {
  const el = document.getElementById(containerId);
  if (el) el.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:8px">
      <div class="skeleton"></div>
      <div class="skeleton" style="height:48px"></div>
      <div class="skeleton" style="height:48px;width:80%"></div>
    </div>`;
}
