const crypto = require('crypto');

// Email notifications. Everything is opt-in per category, rate limited, and one click to turn off.
// Delivery reuses the Resend settings that password reset already uses (RESEND_API_KEY, RESEND_FROM_EMAIL, CLIENT_ORIGIN).
// With no API key it only logs what it would have sent, so local development and tests never email anyone.

const CATEGORIES = {
  messages: { label: 'New messages', description: 'When someone sends you a message' },
  orders: { label: 'Orders', description: 'New orders for your art, and updates on orders you placed' },
  commissions: { label: 'Commissions', description: 'Requests, quotes, delivery and approval' },
  updates: { label: 'Activity and updates', description: 'Reviews, co-creation invites, price drops on saved art, challenge results and verification' }
};

// Opt-in until addresses are verified at signup. Change these to true to switch a category on for everyone by default.
const DEFAULT_PREFS = { messages: false, orders: false, commissions: false, updates: false };

// Which in-app notification types are emailed, and where the button leads. Likes, comments, follows and
// new-artwork posts stay in-app only, so inboxes are not flooded.
const TYPE_RULES = {
  sale: { category: 'orders', path: () => '/notifications', button: 'View order' },
  purchase: { category: 'orders', path: () => '/notifications', button: 'View update' },
  commission: { category: 'commissions', path: () => '/commissions', button: 'Open commissions' },
  collab_invite: { category: 'updates', path: () => '/notifications', button: 'Review invitation' },
  collab_response: { category: 'updates', path: () => '/notifications', button: 'View' },
  review: { category: 'updates', path: () => '/notifications', button: 'View review' },
  review_reply: { category: 'updates', path: () => '/notifications', button: 'View reply' },
  verification: { category: 'updates', path: () => '/settings', button: 'Open settings' },
  challenge: { category: 'updates', path: (n) => (n.targetId ? `/artwork/${n.targetId}` : '/challenges'), button: 'View' },
  price_drop: { category: 'updates', path: (n) => (n.targetId ? `/artwork/${n.targetId}` : '/notifications'), button: 'View artwork' },
  now_available: { category: 'updates', path: (n) => (n.targetId ? `/artwork/${n.targetId}` : '/notifications'), button: 'View artwork' }
};

const DAILY_CAP = 20;                       // emails per person per rolling 24 hours
const DEDUPE_WINDOW = 10 * 60 * 1000;       // identical notification within 10 minutes is sent once
const MESSAGE_WINDOW = 60 * 60 * 1000;      // at most one "new message" email per sender per hour

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const oneLine = (value, max = 120) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

function maskEmail(email) {
  const [name = '', domain = ''] = String(email || '').split('@');
  if (!domain) return '';
  return `${name.slice(0, 1)}${'*'.repeat(Math.max(1, Math.min(name.length - 1, 5)))}@${domain}`;
}

function resolvePrefs(user) {
  const stored = user && typeof user.emailPrefs === 'object' && user.emailPrefs ? user.emailPrefs : {};
  const prefs = {};
  for (const key of Object.keys(DEFAULT_PREFS)) prefs[key] = typeof stored[key] === 'boolean' ? stored[key] : DEFAULT_PREFS[key];
  return prefs;
}

function createEmailNotifier({ User, secret, env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), logger = console }) {
  const apiKey = env.RESEND_API_KEY;
  const from = env.RESEND_FROM_EMAIL || 'Earts <onboarding@resend.dev>';
  const isProduction = env.NODE_ENV === 'production';
  const mode = apiKey ? 'resend' : 'log';

  const sentLog = new Map();    // userId -> timestamps of emails sent in the last 24h
  const recent = new Map();     // dedupe key -> timestamp
  let warnedNoKey = false;

  function appUrl() {
    const configured = env.CLIENT_ORIGIN?.split(',')[0]?.trim();
    const origin = configured || (isProduction ? '' : 'http://localhost:5173');
    return origin ? origin.replace(/\/$/, '') : '';
  }

  const unsubscribeToken = (userId, category) =>
    crypto.createHmac('sha256', secret).update(`email-unsubscribe:${userId}:${category}`).digest('hex');

  function verifyUnsubscribe(userId, category, token) {
    if (!CATEGORIES[category] || typeof token !== 'string') return false;
    const expected = Buffer.from(unsubscribeToken(String(userId), category));
    const given = Buffer.from(token);
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  }

  function allowed(userId, dedupeKey, windowMs) {
    const t = now();
    const list = (sentLog.get(userId) || []).filter(ts => t - ts < 86400000);
    sentLog.set(userId, list);
    if (list.length >= DAILY_CAP) return false;
    if (dedupeKey) {
      const last = recent.get(dedupeKey);
      if (last && t - last < windowMs) return false;
    }
    return true;
  }

  function record(userId, dedupeKey) {
    const t = now();
    sentLog.get(userId)?.push(t);
    if (dedupeKey) recent.set(dedupeKey, t);
    if (recent.size > 5000) for (const [key, ts] of recent) if (t - ts > MESSAGE_WINDOW) recent.delete(key);
  }

  function render({ user, category, heading, line, buttonLabel, buttonPath }) {
    const base = appUrl();
    const buttonUrl = `${base}${buttonPath}`;
    const unsubscribeUrl = `${base}/unsubscribe?u=${encodeURIComponent(user.id)}&c=${category}&t=${unsubscribeToken(user.id, category)}`;
    const settingsUrl = `${base}/settings`;
    const greeting = oneLine(user.firstName || user.username || 'there', 40);
    const text = [`Hi ${greeting},`, '', line, '', `${buttonLabel}: ${buttonUrl}`, '', '--',
      `You get this because you turned on "${CATEGORIES[category].label}" emails on Earts.`,
      `Turn these off: ${unsubscribeUrl}`, `Manage all email settings: ${settingsUrl}`].join('\n');
    const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F4F6FB;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1A1A2E;">
<div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;border:1px solid #E3E8F2;">
<p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#6025EA;letter-spacing:.04em;">EARTS</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;">${escapeHtml(heading)}</h1>
<p style="margin:0 0 8px;font-size:15px;color:#4A5568;">Hi ${escapeHtml(greeting)},</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;">${escapeHtml(line)}</p>
<p style="margin:0 0 28px;"><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;padding:12px 26px;background:#6025EA;color:#FFFFFF;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px;">${escapeHtml(buttonLabel)}</a></p>
<hr style="border:none;border-top:1px solid #E3E8F2;margin:0 0 16px;">
<p style="margin:0;font-size:12px;line-height:1.6;color:#6B7280;">You get this because you turned on “${escapeHtml(CATEGORIES[category].label)}” emails on Earts.<br>
<a href="${escapeHtml(unsubscribeUrl)}" style="color:#6B7280;">Turn these emails off</a> · <a href="${escapeHtml(settingsUrl)}" style="color:#6B7280;">Email settings</a></p>
</div></body></html>`;
    return { text, html, unsubscribeUrl };
  }

  async function deliver({ to, subject, text, html, unsubscribeUrl }) {
    if (!appUrl()) {
      logger.warn('[email] CLIENT_ORIGIN is not set, so email links cannot be built. Nothing was sent.');
      return { sent: false, mode: 'disabled' };
    }
    if (mode === 'log') {
      if (isProduction) {
        if (!warnedNoKey) { warnedNoKey = true; logger.warn('[email] RESEND_API_KEY is not set, so notification emails are not being sent.'); }
        return { sent: false, mode: 'disabled' };
      }
      logger.log(`[email:dev] would send to ${maskEmail(to)} | ${subject}`);
      return { sent: false, mode: 'log' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        signal: controller.signal,
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html, headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` } })
      });
      if (!response.ok) throw new Error(`Resend rejected the email (${response.status})`);
      return { sent: true, mode: 'resend' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendFor({ user, category, subject, heading, line, buttonLabel, buttonPath, dedupeKey, windowMs = DEDUPE_WINDOW }) {
    if (!user || !user.email || !resolvePrefs(user)[category]) return { sent: false, reason: 'not-subscribed' };
    if (!allowed(String(user.id), dedupeKey, windowMs)) return { sent: false, reason: 'rate-limited' };
    const content = render({ user, category, heading, line, buttonLabel, buttonPath });
    try {
      const result = await deliver({ to: user.email, subject: oneLine(subject), text: content.text, html: content.html, unsubscribeUrl: content.unsubscribeUrl });
      if (result.sent) record(String(user.id), dedupeKey);
      return result;
    } catch (err) {
      logger.error(`[email] delivery failed: ${err.message}`);
      return { sent: false, reason: 'failed' };
    }
  }

  // Called for every in-app notification that is created
  async function onNotification(notification) {
    try {
      const rule = TYPE_RULES[notification?.type];
      if (!rule) return;
      const user = await User.findById(notification.userId);
      const title = oneLine(notification.targetTitle, 80);
      const action = oneLine(String(notification.text || '').replace(/:\s*$/, ''), 160);
      const line = `${oneLine(notification.actorName || 'Someone', 60)} ${action}${title ? ` “${title}”` : ''}.`;
      await sendFor({
        user,
        category: rule.category,
        subject: line.replace(/\.$/, ''),
        heading: line.replace(/\.$/, ''),
        line,
        buttonLabel: rule.button,
        buttonPath: rule.path(notification),
        dedupeKey: `${notification.userId}:${notification.type}:${notification.actorName}:${notification.targetId || notification.targetTitle || ''}`
      });
    } catch (err) {
      logger.error(`[email] could not process notification: ${err.message}`);
    }
  }

  async function onMessage({ recipientId, senderId }) {
    try {
      const [user, sender] = await Promise.all([User.findById(recipientId), User.findById(senderId)]);
      const name = oneLine(sender ? (`${sender.firstName || ''} ${sender.lastName || ''}`.trim() || sender.username) : 'Someone', 60);
      await sendFor({
        user,
        category: 'messages',
        subject: `${name} sent you a message`,
        heading: `${name} sent you a message`,
        line: `${name} sent you a message on Earts. Open your inbox to read and reply.`,
        buttonLabel: 'Open messages',
        buttonPath: '/messages',
        dedupeKey: `msg:${recipientId}:${senderId}`,
        windowMs: MESSAGE_WINDOW
      });
    } catch (err) {
      logger.error(`[email] could not process message: ${err.message}`);
    }
  }

  // "Send me a test email" in settings: ignores preferences, still counts towards the daily cap
  async function sendTest(user) {
    if (!allowed(String(user.id), null, 0)) return { sent: false, reason: 'rate-limited', mode };
    const content = render({
      user, category: 'updates', heading: 'Your Earts email notifications work',
      line: 'This is a test email. If you can read this, notifications you turn on will reach this address.',
      buttonLabel: 'Open Earts', buttonPath: '/'
    });
    try {
      const result = await deliver({ to: user.email, subject: 'Test email from Earts', text: content.text, html: content.html, unsubscribeUrl: content.unsubscribeUrl });
      if (result.sent) record(String(user.id), null);
      return { ...result, mode: result.mode || mode };
    } catch (err) {
      logger.error(`[email] test email failed: ${err.message}`);
      return { sent: false, reason: 'failed', mode };
    }
  }

  return { mode, onNotification, onMessage, sendTest, unsubscribeToken, verifyUnsubscribe };
}

module.exports = { createEmailNotifier, CATEGORIES, DEFAULT_PREFS, TYPE_RULES, resolvePrefs, maskEmail };
