// ═══ CONSTANTS ═══

export const CONTRACT_ID_KEY = 'pasabuy_contract_id';
export const RPC_URL_KEY = 'pasabuy_rpc_url';
export const DEFAULT_CONTRACT_ID = 'CA6LHTMGCJFEI7IG3OULVX47MHZ6SZKTGYL6WYAXX6QC2TDYRUP4SSAH';

export const NATIVE_XLM_SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
export const TESTNET_RPC = 'https://soroban-testnet.stellar.org';
export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
export const EXPLORER = 'https://stellar.expert/explorer/testnet';

// Soroban OrderStatus enum discriminant → readable name
export const STATUS_MAP = [
  'Open',       // 0
  'Accepted',   // 1
  'Shipped',    // 2
  'Completed',  // 3
  'Disputed',   // 4
  'Resolved',   // 5
  'Cancelled',  // 6
];

// ═══ XLM CONVERSIONS ═══
// All math is string-based BigInt to avoid floating-point precision errors.

const STROOPS = 10_000_000n; // 1 XLM = 10^7 stroops

/** Converts a human-readable XLM string (e.g. "12.5") to stroops (BigInt). */
export function toStroops(xlm) {
  const str = String(xlm).trim();
  const dot = str.indexOf('.');
  if (dot === -1) return BigInt(str) * STROOPS;
  const int = str.slice(0, dot);
  const frac = str.slice(dot + 1).slice(0, 7).padEnd(7, '0');
  return BigInt(int || '0') * STROOPS + BigInt(frac);
}

/** Converts stroops (BigInt or number) to a human-readable XLM string. */
export function fromStroops(stroops) {
  const bi = BigInt(stroops);
  const sign = bi < 0n ? '-' : '';
  const abs = bi < 0n ? -bi : bi;
  const int = abs / STROOPS;
  const frac = abs % STROOPS;
  return `${sign}${int}.${frac.toString().padStart(7, '0').replace(/0+$/, '') || '0'}`;
}

/** Shortens a Stellar address: "GABCD...WXYZ" */
export function shortAddr(addr) {
  if (!addr || addr.length < 10) return addr || '—';
  return addr.slice(0, 5) + '…' + addr.slice(-4);
}

/**
 * Maps an order's status field (which can be a u32 discriminant, a string, or an object)
 * to a readable status name.
 * 
 * scValToNative returns Soroban enums in different formats depending on SDK version:
 * - Array: ['Open'] or ['Shipped']
 * - Object: { Open: null } or { Shipped: undefined }
 * - Number: 0, 1, 2...
 * - String: 'Open', 'Shipped', '0', '1'...
 */
export function getStatusKey(order) {
  if (!order || order.status == null) return 'Open';
  const s = order.status;
  
  // Array format: ['Open'] or ['Shipped', ...]
  if (Array.isArray(s)) {
    return typeof s[0] === 'string' ? s[0] : 'Open';
  }
  
  // Numeric index
  if (typeof s === 'number') return STATUS_MAP[s] || 'Open';
  
  // String that's a number
  if (typeof s === 'string' && /^\d+$/.test(s)) return STATUS_MAP[parseInt(s)] || 'Open';
  
  // Plain string status name
  if (typeof s === 'string') return s;
  
  // Object like { Open: null } or { Shipped: undefined }
  if (typeof s === 'object' && s !== null) {
    const keys = Object.keys(s);
    return keys.length > 0 ? keys[0] : 'Open';
  }
  
  return 'Open';
}
