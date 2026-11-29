// Server-side validation. The frontend mirrors these rules for instant feedback, but this is the source of truth.
export const RE = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  phone: /^(?:\+?88)?(01[3-9]\d{8})$/,
  name: /^\p{L}[\p{L}\p{M} .'-]{1,79}$/u
};

export class ValidationError extends Error {
  constructor(fields) {
    super('Please correct the highlighted fields.');
    this.status = 422;
    this.fields = fields;
  }
}
export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const normalizePhone = (v) => {
  const m = String(v || '').replace(/[\s-]/g, '').match(RE.phone);
  return m ? m[1] : null;
};

/** Returns a human message when the password is unacceptable, else null. */
export function checkPassword(p) {
  if (typeof p !== 'string' || p.length < 8) return 'Use at least 8 characters.';
  if (Buffer.byteLength(p) > 72) return 'Use 72 bytes or fewer.';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return 'Include an uppercase letter, a lowercase letter and a number.';
  return null;
}

export const isLat = (v) => Number.isFinite(Number(v)) && v !== '' && v !== null && Math.abs(Number(v)) <= 90;
export const isLng = (v) => Number.isFinite(Number(v)) && v !== '' && v !== null && Math.abs(Number(v)) <= 180;

/** Collect field errors; throws one ValidationError if any were added. */
export function validate(run) {
  const fields = {};
  run((field, message) => { fields[field] ??= message; });
  if (Object.keys(fields).length) throw new ValidationError(fields);
}

export const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
