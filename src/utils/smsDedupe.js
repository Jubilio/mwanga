/**
 * Recognises an SMS that is already saved, whichever way it came in: the SMS import
 * page or the Android inbox sync. Both write `SMSID:<fingerprint>` in the note.
 * Older notes have no fingerprint, so they are matched by the transaction code
 * (M-Pesa "DJV2M5U6H4I", "ID Trans: CO261102...") or, for the import page, by the
 * SMS text the note ends with.
 */

const MARKER = 'SMSID:';

/** Same text for the same SMS, whatever the spacing or letter case. */
export function normalizeSmsText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Short stable id of an SMS text (FNV-1a, two seeds, 16 hex characters). */
export function smsFingerprint(text) {
  const normalized = normalizeSmsText(text);
  if (!normalized) return null;
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** The piece each import path adds to the note, e.g. "SMSID:1a2b3c4d5e6f7a8b". */
export function smsMarker(text) {
  const fp = smsFingerprint(text);
  return fp ? `${MARKER}${fp}` : null;
}

// The import page note ends with "| SMS: <texto>" (possibly cut at 1000 characters).
function savedSmsText(note) {
  const at = note.lastIndexOf('SMS: ');
  return at >= 0 ? normalizeSmsText(note.slice(at + 5)) : '';
}

/**
 * The saved transaction that already holds this SMS, or null.
 *
 * @param {Array} transacoes transactions in store shape (nota/desc) or API shape (note/description)
 * @param {{ text?: string, transactionId?: string|null }} sms
 */
export function findSmsDuplicate(transacoes = [], { text = '', transactionId = null } = {}) {
  const marker = smsMarker(text);
  const normalized = normalizeSmsText(text);
  // Short codes ("123") could sit inside an unrelated note.
  const code = transactionId && String(transactionId).trim().length >= 6 ? String(transactionId).trim() : null;

  for (const tx of transacoes || []) {
    const note = String(tx?.nota ?? tx?.note ?? '');
    const desc = String(tx?.desc ?? tx?.description ?? '');
    if (marker && note.includes(marker)) return tx;
    if (code && (note.includes(code) || desc.includes(code))) return tx;
    if (normalized.length >= 40 && note.includes('SMS: ')) {
      const saved = savedSmsText(note);
      if (saved.length >= 40 && (saved === normalized || normalized.startsWith(saved) || saved.startsWith(normalized))) return tx;
    }
  }
  return null;
}
