import { isConnected, requestAccess, signTransaction, getNetworkDetails } from '@stellar/freighter-api';

let _publicKey = null;

/** Returns the connected public key, or null. */
export function getPublicKey() {
  return _publicKey;
}

/** Set public key (used for restoring from session). */
export function setPublicKey(key) {
  _publicKey = key;
}

/** Connect to Freighter and return the public key. */
export async function connectWallet() {
  const connResult = await isConnected();
  // Freighter v6 returns { isConnected: boolean }
  const connected = connResult && (connResult.isConnected !== undefined ? connResult.isConnected : connResult);
  if (!connected) throw new Error('Freighter extension not found. Please install it.');

  const accessObj = await requestAccess();
  if (accessObj.error) throw new Error(accessObj.error);

  const networkResult = await getNetworkDetails();
  if (networkResult.error) {
    throw new Error('Could not get network details: ' + networkResult.error);
  }
  if (networkResult.network && networkResult.network !== 'TESTNET') {
    throw new Error('Please switch your Freighter wallet to Testnet.');
  }

  _publicKey = accessObj.address;
  // Persist for page refreshes
  sessionStorage.setItem('pasabuy_wallet', _publicKey);
  return _publicKey;
}

/**
 * Sign a transaction XDR via Freighter.
 * Returns the signed XDR string.
 */
export async function signTx(xdr, networkPassphrase) {
  const result = await signTransaction(xdr, {
    networkPassphrase,
  });
  if (result.error) throw new Error('Signing rejected: ' + result.error);
  return result.signedTxXdr;
}
