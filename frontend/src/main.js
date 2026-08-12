import './style.css';
import { connectWallet, getPublicKey, setPublicKey } from './wallet.js';
import * as api from './contract.js';
import { toast, confirmModal, setLoading, renderOrderCard, renderOrderDetail, renderEmpty, renderLoading } from './ui.js';
import { toStroops, fromStroops, shortAddr, getStatusKey, CONTRACT_ID_KEY, RPC_URL_KEY, TESTNET_RPC, DEFAULT_CONTRACT_ID } from './utils.js';
import { savePendingNote, clearPendingNote, saveNote, addTxHistory, getTxHistory } from './storage.js';

// ═══ STATE ═══

const ROLE_KEY = 'pasabuy_role';
function contractId() { return localStorage.getItem(CONTRACT_ID_KEY) || DEFAULT_CONTRACT_ID; }
function getRole() { return localStorage.getItem(ROLE_KEY); }
function setRoleStore(role) { localStorage.setItem(ROLE_KEY, role); }

let cachedOrders = [];
let cacheTimestamp = 0;
const CACHE_TTL = 15000; // 15s

// ═══ HASH ROUTER ═══

function navigate(hash) {
  window.location.hash = hash;
}

function getRoute() {
  return window.location.hash.slice(1) || '/';
}

function handleRoute() {
  const route = getRoute();
  const parts = route.split('/').filter(Boolean);

  // Determine page
  let pageId;
  if (route === '/' || route === '') pageId = 'page-landing';
  else if (route === '/role') pageId = 'page-role';
  else if (route === '/buyer') pageId = 'page-buyer';
  else if (route === '/agent') pageId = 'page-agent';
  else if (parts[0] === 'order' && parts[1]) pageId = 'page-detail';
  else if (route === '/track') pageId = 'page-track';
  else if (route === '/connect') pageId = 'page-connect';
  else if (route === '/activity') pageId = 'page-activity';
  else pageId = 'page-landing';

  showPage(pageId);

  // Page-specific init
  if (pageId === 'page-buyer' && getPublicKey()) loadBuyerOrders();
  if (pageId === 'page-agent') { loadOpenOrders(); if (getPublicKey()) { loadAgentOrders(); updateAgentStats(); } }
  if (pageId === 'page-detail' && parts[1]) loadDetailFromRoute(parseInt(parts[1]));
  if (pageId === 'page-track') initTracker();
  if (pageId === 'page-activity') renderActivityPage();
}

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => {
    p.style.display = 'none';
    p.classList.remove('active');
  });
  const page = document.getElementById(pageId);
  if (page) { page.style.display = 'block'; page.classList.add('active'); }

  // Header visible on dashboard pages
  const header = document.getElementById('app-header');
  const noHeader = ['page-landing', 'page-role', 'page-connect'].includes(pageId);
  header.style.display = noHeader ? 'none' : '';

  // Update role badge
  const role = getRole();
  const badge = document.getElementById('role-badge');
  if (role && badge) badge.textContent = role === 'buyer' ? 'Buyer' : 'Agent';
}

async function loadDetailFromRoute(orderId) {
  if (!orderId) return;
  const el = document.getElementById('detail-content');
  el.innerHTML = '<div class="empty-state"><span class="spinner"></span></div>';
  try {
    let order = cachedOrders.find(o => Number(o.id) === orderId);
    if (!order) order = await api.fetchOrder(orderId);
    const role = getRole() || 'buyer';
    el.innerHTML = renderOrderDetail(order, role);
  } catch (e) {
    el.innerHTML = `<div class="empty-state"><div class="empty-title">Order not found</div><div class="empty-desc">${e.message}</div></div>`;
  }
}

// ═══ WALLET ═══

function updateWalletBtn() {
  const btn = document.getElementById('wallet-btn');
  const pub = getPublicKey();
  btn.textContent = pub ? shortAddr(pub) : 'Connect Wallet';
}

async function handleConnect() {
  const btn = document.getElementById('wallet-btn');
  setLoading(btn, true, 'Connecting...');
  try {
    await connectWallet();
    toast('Wallet connected!', 'success');
    updateWalletBtn();
    handleRoute(); // Reload current page data
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    setLoading(btn, false);
    updateWalletBtn();
  }
}

// ═══ CONFIG ═══

function openConfig() {
  document.getElementById('config-drawer').classList.add('open');
  document.getElementById('drawer-overlay').classList.add('open');
  document.getElementById('config-contract').value = contractId();
  document.getElementById('config-rpc').value = localStorage.getItem(RPC_URL_KEY) || TESTNET_RPC;
}
function closeConfig() {
  document.getElementById('config-drawer').classList.remove('open');
  document.getElementById('drawer-overlay').classList.remove('open');
}
function saveConfig() {
  const cid = document.getElementById('config-contract').value.trim();
  const rpcUrl = document.getElementById('config-rpc').value.trim();
  if (cid) localStorage.setItem(CONTRACT_ID_KEY, cid);
  if (rpcUrl) localStorage.setItem(RPC_URL_KEY, rpcUrl);
  closeConfig();
  toast('Settings saved!', 'success');
}

// ═══ CREATE ORDER ═══

async function handleCreateOrder() {
  if (!getPublicKey()) { navigate('/connect'); return; }
  if (!contractId()) { toast('Set Contract ID in settings.', 'error'); return; }

  const name = document.getElementById('item-name').value.trim();
  const amountStr = document.getElementById('order-amount').value;
  const feeStr = document.getElementById('order-fee').value;
  const notes = document.getElementById('order-notes').value.trim();

  if (!name) { toast('Enter an item code.', 'error'); return; }
  if (!amountStr || parseFloat(amountStr) <= 0) { toast('Enter a valid amount.', 'error'); return; }
  if (!feeStr || parseFloat(feeStr) < 0) { toast('Enter a valid fee.', 'error'); return; }

  const amount = toStroops(amountStr);
  const fee = toStroops(feeStr);
  if (fee >= amount) { toast('Fee must be less than total.', 'error'); return; }

  const ok = await confirmModal('🔒', 'Lock funds in escrow?', `Locking ${amountStr} XLM for "${name}". Released only on confirmed delivery or dispute resolution.`);
  if (!ok) return;

  if (notes) savePendingNote(notes);

  const btn = document.getElementById('create-btn');
  setLoading(btn, true, 'Posting...');
  try {
    const txHash = await api.createOrder(name, amount, fee);
    const count = await api.fetchOrderCount();
    if (notes) { saveNote(count, notes); clearPendingNote(); }
    addTxHistory(count, 'created', txHash);
    toast('Order created! Funds locked.', 'success', txHash);
    document.getElementById('item-name').value = '';
    document.getElementById('order-amount').value = '';
    document.getElementById('order-fee').value = '';
    document.getElementById('order-notes').value = '';
    document.getElementById('fee-preview').style.display = 'none';
    cachedOrders = []; // Bust cache
    loadBuyerOrders();
  } catch (e) {
    toast('Failed: ' + e.message, 'error');
  } finally {
    setLoading(btn, false);
  }
}

// ═══ ORDER ACTIONS ═══

async function handleOrderAction(action, orderId, btn) {
  if (!getPublicKey()) { navigate('/connect'); return; }

  if (action === 'accept') {
    const ok = await confirmModal('🤝', 'Accept this order?', 'You commit to buying and shipping this item. You earn the fee on confirmed delivery.');
    if (!ok) return;
    setLoading(btn, true, 'Accepting...');
    try {
      const tx = await api.acceptOrder(orderId);
      addTxHistory(orderId, 'accepted', tx);
      toast(`Order #${orderId} accepted!`, 'success', tx);
      cachedOrders = [];
      loadOpenOrders(); loadAgentOrders(); updateAgentStats();
    } catch (e) { toast('Failed: ' + e.message, 'error'); }
    finally { setLoading(btn, false); }
  }

  if (action === 'ship') {
    const ok = await confirmModal('📦', 'Mark as shipped?', 'Confirm you purchased and shipped the item.');
    if (!ok) return;
    setLoading(btn, true, 'Updating...');
    try {
      const tx = await api.markShipped(orderId);
      addTxHistory(orderId, 'shipped', tx);
      toast(`Order #${orderId} shipped!`, 'success', tx);
      cachedOrders = [];
      loadAgentOrders(); updateAgentStats();
    } catch (e) { toast('Failed: ' + e.message, 'error'); }
    finally { setLoading(btn, false); }
  }

  if (action === 'confirm') {
    const ok = await confirmModal('✅', 'Confirm delivery?', 'This releases all XLM to the agent. Irreversible.');
    if (!ok) return;
    setLoading(btn, true, 'Confirming...');
    try {
      const tx = await api.confirmDelivery(orderId);
      addTxHistory(orderId, 'confirmed', tx);
      toast('Delivery confirmed! Agent paid.', 'success', tx);
      cachedOrders = [];
      loadBuyerOrders();
    } catch (e) { toast('Failed: ' + e.message, 'error'); }
    finally { setLoading(btn, false); }
  }

  if (action === 'dispute') {
    const ok = await confirmModal('⚠️', 'File a dispute?', 'Funds freeze until admin resolves it.');
    if (!ok) return;
    setLoading(btn, true, 'Filing...');
    try {
      const tx = await api.raiseDispute(orderId);
      addTxHistory(orderId, 'disputed', tx);
      toast('Dispute filed. Funds frozen.', 'info', tx);
      cachedOrders = [];
      loadBuyerOrders();
    } catch (e) { toast('Failed: ' + e.message, 'error'); }
    finally { setLoading(btn, false); }
  }
}

// ═══ LOAD ORDERS ═══

async function fetchAllOrders() {
  if (cachedOrders.length && Date.now() - cacheTimestamp < CACHE_TTL) return cachedOrders;
  const count = await api.fetchOrderCount();
  if (count === 0) { cachedOrders = []; cacheTimestamp = Date.now(); return []; }
  const results = await Promise.allSettled(
    Array.from({ length: count }, (_, i) => api.fetchOrder(i + 1))
  );
  cachedOrders = results.filter(r => r.status === 'fulfilled' && r.value).map(r => r.value);
  cacheTimestamp = Date.now();
  return cachedOrders;
}

async function loadBuyerOrders() {
  if (!getPublicKey() || !contractId()) { renderEmpty('buyer-orders', 'Connect your wallet to see orders.'); return; }
  renderLoading('buyer-orders');
  try {
    const orders = await fetchAllOrders();
    const mine = orders.filter(o => o.buyer === getPublicKey());
    if (mine.length === 0) { renderEmpty('buyer-orders', 'No orders yet', 'Post your first request using the form.'); return; }
    document.getElementById('buyer-orders').innerHTML = mine.reverse().map(o => renderOrderCard(o, 'buyer')).join('');
  } catch (e) { renderEmpty('buyer-orders', 'Error loading orders', e.message); }
}

async function loadOpenOrders() {
  if (!contractId()) { renderEmpty('open-orders', 'Contract not configured.'); return; }
  renderLoading('open-orders');
  try {
    const orders = await fetchAllOrders();
    const open = orders.filter(o => getStatusKey(o) === 'Open');
    if (open.length === 0) { renderEmpty('open-orders', 'No open requests', 'Check back later for new requests.'); return; }
    document.getElementById('open-orders').innerHTML = open.reverse().map(o => renderOrderCard(o, 'agent')).join('');
  } catch (e) { renderEmpty('open-orders', 'Error loading', e.message); }
}

async function loadAgentOrders() {
  if (!getPublicKey() || !contractId()) { renderEmpty('agent-orders', 'Connect wallet to see your jobs.'); return; }
  renderLoading('agent-orders');
  try {
    const orders = await fetchAllOrders();
    const mine = orders.filter(o => o.agent === getPublicKey());
    if (mine.length === 0) { renderEmpty('agent-orders', 'No active jobs', 'Accept a request above to get started.'); return; }
    document.getElementById('agent-orders').innerHTML = mine.reverse().map(o => renderOrderCard(o, 'agent')).join('');
  } catch (e) { renderEmpty('agent-orders', 'Error', e.message); }
}

async function updateAgentStats() {
  if (!getPublicKey()) return;
  try {
    const orders = await fetchAllOrders();
    const mine = orders.filter(o => o.agent === getPublicKey());
    const completed = mine.filter(o => getStatusKey(o) === 'Completed');
    const active = mine.filter(o => { const s = getStatusKey(o); return s === 'Accepted' || s === 'Shipped'; });
    const earned = completed.reduce((sum, o) => sum + BigInt(o.amount || 0), 0n);
    document.getElementById('stat-completed').textContent = completed.length;
    document.getElementById('stat-active').textContent = active.length;
    document.getElementById('stat-earned').textContent = earned > 0n ? fromStroops(earned) : '0';
  } catch (_) {}
}

// ═══ PUBLIC TRACKER ═══

function initTracker() {
  const input = document.getElementById('track-input');
  const btn = document.getElementById('track-btn');
  const result = document.getElementById('track-result');
  // Check if URL has order id
  const route = getRoute();
  const match = route.match(/^\/track\/(\d+)$/);
  if (match) {
    input.value = match[1];
    trackOrder(parseInt(match[1]), result);
  }
}

async function trackOrder(id, resultEl) {
  resultEl.innerHTML = '<div class="empty-state"><span class="spinner"></span></div>';
  try {
    const order = await api.fetchOrder(id);
    resultEl.innerHTML = renderOrderDetail(order, 'viewer');
  } catch (e) {
    resultEl.innerHTML = `<div class="empty-state"><div class="empty-title">Order #${id} not found</div><div class="empty-desc">${e.message}</div></div>`;
  }
}

// ═══ ACTIVITY PAGE ═══

function renderActivityPage() {
  const history = getTxHistory();
  const el = document.getElementById('activity-list');
  if (!history.length) {
    el.innerHTML = '<div class="empty-state"><div class="empty-title">No activity yet</div><div class="empty-desc">Your transaction history will appear here.</div></div>';
    return;
  }
  el.innerHTML = history.map(h => {
    const time = new Date(h.timestamp).toLocaleString();
    const actionLabels = { created: 'Created order', accepted: 'Accepted order', shipped: 'Marked shipped', confirmed: 'Confirmed delivery', disputed: 'Filed dispute' };
    const label = actionLabels[h.action] || h.action;
    const link = h.txHash ? `<a href="https://stellar.expert/explorer/testnet/tx/${h.txHash}" target="_blank" rel="noopener" class="activity-tx">View tx</a>` : '';
    return `<div class="activity-item">
      <div class="activity-main">
        <span class="activity-label">${label}</span>
        <span class="activity-order">#${h.orderId}</span>
      </div>
      <div class="activity-meta">
        <span class="activity-time">${time}</span>
        ${link}
      </div>
    </div>`;
  }).join('');
}

// ═══ FEE PREVIEW ═══

function updateFeePreview() {
  const amountStr = document.getElementById('order-amount').value;
  const feeStr = document.getElementById('order-fee').value;
  const preview = document.getElementById('fee-preview');
  if (!amountStr) { preview.style.display = 'none'; return; }
  preview.style.display = 'block';
  const amount = parseFloat(amountStr) || 0;
  const fee = parseFloat(feeStr) || 0;
  document.getElementById('preview-item').textContent = `${(amount - fee).toFixed(2)} XLM`;
  document.getElementById('preview-fee').textContent = `${fee.toFixed(2)} XLM`;
  document.getElementById('preview-total').textContent = `${amount.toFixed(2)} XLM`;
}

// ═══ INIT ═══

document.addEventListener('DOMContentLoaded', () => {
  // Restore wallet
  const saved = sessionStorage.getItem('pasabuy_wallet');
  if (saved) setPublicKey(saved);
  updateWalletBtn();

  // Route on load
  const route = getRoute();
  if (route === '/' && getRole()) {
    navigate(getRole() === 'buyer' ? '/buyer' : '/agent');
  } else {
    handleRoute();
  }

  // Listen for hash changes (back/forward)
  window.addEventListener('hashchange', handleRoute);

  // ─── Landing CTAs ───
  document.getElementById('landing-start').addEventListener('click', () => navigate('/role'));
  document.getElementById('landing-start-2').addEventListener('click', () => navigate('/role'));

  // ─── Role selection ───
  document.querySelectorAll('.role-card').forEach(card => {
    card.addEventListener('click', () => {
      setRoleStore(card.dataset.role);
      navigate(card.dataset.role === 'buyer' ? '/buyer' : '/agent');
    });
  });

  // ─── Header ───
  document.getElementById('logo-home').addEventListener('click', () => {
    const r = getRole();
    navigate(r ? (r === 'buyer' ? '/buyer' : '/agent') : '/');
  });
  document.getElementById('switch-role-btn').addEventListener('click', () => navigate('/role'));
  document.getElementById('wallet-btn').addEventListener('click', handleConnect);
  document.getElementById('config-btn').addEventListener('click', openConfig);
  document.getElementById('config-close').addEventListener('click', closeConfig);
  document.getElementById('drawer-overlay').addEventListener('click', closeConfig);
  document.getElementById('config-save').addEventListener('click', saveConfig);

  // ─── Nav links ───
  document.getElementById('nav-track')?.addEventListener('click', () => navigate('/track'));
  document.getElementById('nav-activity')?.addEventListener('click', () => navigate('/activity'));

  // ─── Buyer form ───
  const itemInput = document.getElementById('item-name');
  const counter = document.getElementById('item-name-counter');
  itemInput.addEventListener('input', () => { counter.textContent = `${itemInput.value.length}/9`; });
  document.getElementById('create-btn').addEventListener('click', handleCreateOrder);
  document.getElementById('order-amount').addEventListener('input', updateFeePreview);
  document.getElementById('order-fee').addEventListener('input', updateFeePreview);

  // ─── Refresh ───
  document.getElementById('buyer-refresh').addEventListener('click', () => { cachedOrders = []; loadBuyerOrders(); });
  document.getElementById('open-refresh').addEventListener('click', () => { cachedOrders = []; loadOpenOrders(); });
  document.getElementById('agent-refresh').addEventListener('click', () => { cachedOrders = []; loadAgentOrders(); updateAgentStats(); });

  // ─── Detail back ───
  document.getElementById('detail-back').addEventListener('click', () => {
    const r = getRole();
    navigate(r ? (r === 'buyer' ? '/buyer' : '/agent') : '/');
  });

  // ─── Tracker ───
  document.getElementById('track-btn').addEventListener('click', () => {
    const id = parseInt(document.getElementById('track-input').value);
    if (!id || id < 1) { toast('Enter a valid order ID.', 'error'); return; }
    trackOrder(id, document.getElementById('track-result'));
  });
  document.getElementById('track-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('track-btn').click();
  });

  // ─── Connect page CTA ───
  document.getElementById('connect-wallet-btn')?.addEventListener('click', handleConnect);

  // ─── Delegated clicks ───
  document.addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      e.stopPropagation();
      handleOrderAction(actionBtn.dataset.action, parseInt(actionBtn.dataset.id), actionBtn);
      return;
    }
    const card = e.target.closest('[data-view-order]');
    if (card) {
      const id = parseInt(card.dataset.viewOrder);
      navigate('/order/' + id);
    }
  });

  // ─── Keyboard ───
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('modal-overlay').classList.contains('open')) { document.getElementById('modal-cancel')?.click(); return; }
      if (document.getElementById('config-drawer').classList.contains('open')) { closeConfig(); return; }
      if (document.getElementById('page-detail').classList.contains('active')) { window.history.back(); return; }
    }
  });
});
