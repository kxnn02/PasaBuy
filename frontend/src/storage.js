/**
 * Local storage manager for order notes, preferences, and history.
 * None of this data goes on-chain — it's browser-local for UX.
 */

const NOTES_KEY = 'pasabuy_order_notes';
const HISTORY_KEY = 'pasabuy_tx_history';

// ═══ ORDER NOTES ═══
// Stored as { [orderId]: "note text" }

export function getOrderNotes() {
  try {
    return JSON.parse(localStorage.getItem(NOTES_KEY)) || {};
  } catch { return {}; }
}

export function getNote(orderId) {
  return getOrderNotes()[String(orderId)] || '';
}

export function saveNote(orderId, text) {
  const notes = getOrderNotes();
  if (text.trim()) {
    notes[String(orderId)] = text.trim();
  } else {
    delete notes[String(orderId)];
  }
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}

// ═══ PENDING NOTES ═══
// Notes written before order creation (stored by item name as key)

export function savePendingNote(note) {
  localStorage.setItem('pasabuy_pending_note', note);
}

export function getPendingNote() {
  return localStorage.getItem('pasabuy_pending_note') || '';
}

export function clearPendingNote() {
  localStorage.removeItem('pasabuy_pending_note');
}

// ═══ TRANSACTION HISTORY ═══
// Array of { orderId, action, txHash, timestamp }

export function addTxHistory(orderId, action, txHash) {
  const history = getTxHistory();
  history.unshift({
    orderId,
    action,
    txHash,
    timestamp: Date.now(),
  });
  // Keep last 50 entries
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
}

export function getTxHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch { return []; }
}
