const nodemailer = require('nodemailer');

const SEND_TIMEOUT_MS = 10000;
const DEFINITE_REJECTIONS = new Set(['sandbox_restricted', 'invalid_sender', 'auth_failed']);
const PLAIN_EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

// Strip CR/LF to prevent email header injection
const stripHeaderNewlines = (value) =>
  typeof value === 'string' ? value.replace(/[\r\n]+/g, ' ').trim() : '';

const maskEmail = (email) => {
  const clean = stripHeaderNewlines(email);
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return local[0] + '***@' + domain;
};

const getTransportMode = () =>
  (process.env.MAIL_TRANSPORT || 'console').trim().toLowerCase();

const getFallbackMode = () => {
  const fb = (process.env.MAIL_FALLBACK_TRANSPORT || '').trim().toLowerCase();
  return fb === 'smtp' || fb === 'console' ? fb : null;
};

const validateDevRedirect = () => {
  const raw = process.env.MAIL_DEV_REDIRECT_TO;
  if (!raw) return null;
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  if (/[\r\n]/.test(raw) || raw.includes(',')) {
    console.warn('[MAIL] Ignoring invalid MAIL_DEV_REDIRECT_TO (must be a single plain email without CR/LF)');
    return null;
  }
  const trimmed = raw.trim();
  if (!PLAIN_EMAIL_RE.test(trimmed)) {
    console.warn('[MAIL] Ignoring invalid MAIL_DEV_REDIRECT_TO format');
    return null;
  }
  return trimmed;
};

const validateMailConfig = () => {
  const mode = getTransportMode();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && process.env.MAIL_DEV_REDIRECT_TO) {
    console.warn('WARN [PRODUCTION]: MAIL_DEV_REDIRECT_TO is set and will be ignored in production');
  }

  if (mode === 'smtp') {
    const missing = ['MAIL_HOST', 'MAIL_PORT', 'MAIL_USER', 'MAIL_PASS'].filter(
      (k) => !process.env[k]
    );
    if (missing.length > 0) {
      const prefix = isProd ? 'WARN [PRODUCTION]' : 'WARN';
      console.warn(prefix + ': MAIL_TRANSPORT=smtp is selected but missing env vars: ' + missing.join(', '));
    }
  } else if (mode === 'resend') {
    if (!process.env.RESEND_API_KEY) {
      const prefix = isProd ? 'WARN [PRODUCTION]' : 'WARN';
      console.warn(prefix + ': MAIL_TRANSPORT=resend is selected but RESEND_API_KEY is missing');
    }
    const from = process.env.MAIL_FROM || '';
    if (!from || from.toLowerCase().includes('resend.dev')) {
      console.warn('WARN: MAIL_TRANSPORT=resend with resend.dev sandbox sender can only deliver to the Resend account owner email');
    }
  }
};

const classifyError = ({ status, message = '', code = '' }) => {
  const msg = String(message).toLowerCase();
  const errCode = String(code).toUpperCase();

  if (errCode === 'ETIMEDOUT' || errCode === 'ABORT_ERR' || msg.includes('timed out') || msg.includes('abort')) {
    return { reason: 'timeout', hint: 'Mail provider timed out. Check network connectivity or provider status.' };
  }
  if (['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'EAI_AGAIN', 'EHOSTUNREACH'].includes(errCode) || msg.includes('fetch failed') || msg.includes('network')) {
    return { reason: 'network', hint: 'Network error reaching mail provider. Verify host/port and outbound connectivity.' };
  }
  if (status === 429 || msg.includes('rate limit') || msg.includes('too many requests')) {
    return { reason: 'rate_limited', hint: 'Provider rate limit exceeded. Wait before retrying or upgrade plan.' };
  }
  if (status === 401 || errCode === 'EAUTH' || msg.includes('invalid login') || msg.includes('api key')) {
    return { reason: 'auth_failed', hint: 'Check RESEND_API_KEY or MAIL_USER/MAIL_PASS credentials.' };
  }
  if (status === 403) {
    const isSandbox = msg.includes('testing emails') || msg.includes('own email') || msg.includes('sandbox');
    const isDomain = msg.includes('verify a domain') || msg.includes('domain is not verified') || msg.includes('from address');
    if (isSandbox) {
      return { reason: 'sandbox_restricted', hint: 'sandbox sender can only deliver to the account owner. Verify a domain or use MAIL_DEV_REDIRECT_TO / smtp.' };
    }
    if (isDomain) {
      return { reason: 'invalid_sender', hint: 'Sender domain is not verified. Verify your domain or update MAIL_FROM.' };
    }
    return { reason: 'unknown', hint: 'Provider returned 403 (could be sandbox recipient restriction or unverified MAIL_FROM domain).' };
  }
  if (status === 422 || msg.includes('invalid `from`') || msg.includes('sender')) {
    return { reason: 'invalid_sender', hint: 'Invalid or unverified MAIL_FROM sender address.' };
  }
  return { reason: 'unknown', hint: 'Check mail provider configuration and server logs.' };
};

const sendWithTimeout = (promise, ms) => {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Mail send timed out');
      err.code = 'ETIMEDOUT';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
};

const internals = {
  sendViaSmtp: async ({ from, to, subject, html, text }, timeoutMs = SEND_TIMEOUT_MS) => {
    const transporter = nodemailer.createTransport({
      host: process.env.MAIL_HOST,
      port: Number(process.env.MAIL_PORT || 587),
      secure: String(process.env.MAIL_SECURE || '').toLowerCase() === 'true',
      auth: process.env.MAIL_USER && process.env.MAIL_PASS ? { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS } : undefined,
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
    });
    try {
      await sendWithTimeout(transporter.sendMail({ from, to, subject, html, text }), timeoutMs);
    } finally {
      if (typeof transporter.close === 'function') transporter.close();
    }
  },
  sendViaResend: async ({ from, to, subject, html, text }, timeoutMs = SEND_TIMEOUT_MS) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject, html, text }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const err = new Error(data.message || 'Resend API responded with status ' + res.status);
        err.status = res.status;
        throw err;
      }
    } finally {
      clearTimeout(timer);
    }
  },
};

const attemptSend = async (mode, payload, remainingMs) => {
  if (mode === 'console') {
    console.log('[MAIL:console] to="' + maskEmail(payload.to) + '" subject="' + payload.subject + '"');
    return { ok: true, transport: 'console' };
  }
  if (mode === 'smtp') {
    await internals.sendViaSmtp(payload, remainingMs);
    console.log('[MAIL:smtp] sent to ' + maskEmail(payload.to) + ' subject="' + payload.subject + '"');
    return { ok: true, transport: 'smtp' };
  }
  if (mode === 'resend') {
    await internals.sendViaResend(payload, remainingMs);
    console.log('[MAIL:resend] sent to ' + maskEmail(payload.to) + ' subject="' + payload.subject + '"');
    return { ok: true, transport: 'resend' };
  }
  return { ok: false, reason: 'unknown', hint: 'Unknown MAIL_TRANSPORT=' + mode, transport: mode };
};

const sendMail = async ({ to, subject, html, text }) => {
  const safeTo = stripHeaderNewlines(to);
  const safeSubject = stripHeaderNewlines(subject);
  const from = stripHeaderNewlines(process.env.MAIL_FROM || 'Lost & Found <noreply@lostfound.local>');
  if (!safeTo || !safeSubject) return { ok: false, reason: 'invalid_sender' };

  // Apply dev redirect once before primary/fallback so fallback uses the same target
  const redirectTarget = validateDevRedirect();
  const effectiveTo = redirectTarget || safeTo;
  const effectiveSubject = redirectTarget ? '[to: ' + maskEmail(safeTo) + '] ' + safeSubject : safeSubject;
  const payload = { from, to: effectiveTo, subject: effectiveSubject, html, text };
  const primaryMode = getTransportMode();
  const deadline = Date.now() + SEND_TIMEOUT_MS;

  const runMode = async (mode) => {
    const remaining = Math.max(100, deadline - Date.now());
    try {
      return await attemptSend(mode, payload, remaining);
    } catch (err) {
      const classified = classifyError({ mode, status: err.status || err.responseCode, message: err.message, code: err.code || err.name });
      console.error('[MAIL:' + mode + '] rejected (' + classified.reason + ') for ' + maskEmail(effectiveTo) + ': ' + classified.hint);
      return { ok: false, reason: classified.reason, hint: classified.hint, transport: mode };
    }
  };

  const primaryResult = await runMode(primaryMode);
  if (primaryResult.ok) return { ok: true, transport: primaryResult.transport };

  // Only fall back on definite rejections (never on timeout/network/rate_limited/unknown)
  const fallbackMode = getFallbackMode();
  if (fallbackMode && fallbackMode !== primaryMode && DEFINITE_REJECTIONS.has(primaryResult.reason) && deadline - Date.now() > 100) {
    const fbResult = await runMode(fallbackMode);
    if (fbResult.ok) return { ok: true, transport: fbResult.transport };
    return { ok: false, reason: fbResult.reason, hint: fbResult.hint, transport: fbResult.transport };
  }
  return { ok: false, reason: primaryResult.reason, hint: primaryResult.hint, transport: primaryResult.transport };
};

module.exports = { sendMail, validateMailConfig, stripHeaderNewlines, maskEmail, classifyError, internals };
