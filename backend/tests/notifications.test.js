require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/lostfound_test';

if (TEST_MONGO_URI === process.env.MONGO_URI) {
  throw new Error('SAFETY CHECK: TEST_MONGO_URI must not equal MONGO_URI');
}

// Mock Cloudinary helper before requiring routes
const cloudinaryUploadPath = require.resolve('../utils/cloudinaryUpload');
require.cache[cloudinaryUploadPath] = {
  id: cloudinaryUploadPath,
  filename: cloudinaryUploadPath,
  loaded: true,
  exports: {
    uploadImage: async () => ({
      url: 'https://res.cloudinary.com/test/image/upload/v1/lost-found/mock.jpg',
      publicId: 'lost-found/mock_' + Date.now(),
    }),
    deleteImage: async () => {},
  },
};

const User = require('../models/User');
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const mailer = require('../services/mailer');
const itemRoutes = require('../routes/items');
const claimRoutes = require('../routes/claims');
const userRoutes = require('../routes/users');
const { expireOverdueClaims } = require('../utils/claimExpiry');
const { notFoundHandler, errorHandler } = require('../middleware/errorHandler');

let server;
let baseUrl;

const makeToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '1h' });

const apiFetch = async (urlPath, { method = 'GET', token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
};

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 60));

describe('Email Notifications & User Preferences', () => {
  let sentEmails;
  let mailMock;

  before(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([User.deleteMany({}), Item.deleteMany({}), Claim.deleteMany({})]);

    const app = express();
    app.use(express.json());
    app.use('/api/items', itemRoutes);
    app.use('/api/claims', claimRoutes);
    app.use('/api/users', userRoutes);
    app.use('/api', notFoundHandler);
    app.use(errorHandler);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  afterEach(async () => {
    if (mailMock) {
      mailMock.mock.restore();
      mailMock = null;
    }
    await Promise.all([User.deleteMany({}), Item.deleteMany({}), Claim.deleteMany({})]);
  });

  const setupMailSpy = (impl) => {
    sentEmails = [];
    mailMock = require('node:test').mock.method(mailer, 'sendMail', async (payload) => {
      sentEmails.push(payload);
      if (impl) return impl(payload);
      return { ok: true };
    });
  };

  it('sends claim_received (no claimant email), claim_approved (with owner contact), claim_on_hold (no contact), and handover_completed for Found item', async () => {
    setupMailSpy();
    const owner = await User.create({ name: 'Owner', email: 'owner@test.com', password: 'Password1' });
    const claimA = await User.create({ name: 'Alice', email: 'alice@test.com', password: 'Password1' });
    const claimB = await User.create({ name: 'Bob', email: 'bob@test.com', password: 'Password1' });

    const item = await Item.create({
      itemName: 'Found Backpack',
      description: 'Black backpack',
      type: 'Found',
      location: 'Library',
      date: new Date(),
      contactInfo: 'owner@test.com',
      handoverPoint: 'Security Desk A',
      postedBy: owner._id,
    });

    const rA = await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(claimA),
      body: { kind: 'ownership', answer: 'Has a math notebook inside' },
    });
    assert.equal(rA.status, 201);
    await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(claimB),
      body: { kind: 'ownership', answer: 'Has a red keychain attached' },
    });
    await flushMicrotasks();

    const receivedMails = sentEmails.filter((m) => m.subject.startsWith('New Ownership Claim'));
    assert.equal(receivedMails.length, 2);
    assert.equal(receivedMails[0].to, 'owner@test.com');
    assert.ok(!receivedMails[0].html.includes('alice@test.com'));

    sentEmails.length = 0;
    await apiFetch(`/api/claims/${rA.data._id}/approve`, {
      method: 'PATCH',
      token: makeToken(owner),
      body: { responseNote: 'See you at 3pm' },
    });
    await flushMicrotasks();

    const approvedMail = sentEmails.find((m) => m.to === 'alice@test.com');
    const onHoldMail = sentEmails.find((m) => m.to === 'bob@test.com');
    assert.ok(approvedMail);
    assert.ok(approvedMail.html.includes('owner@test.com'));
    assert.ok(approvedMail.html.includes('Security Desk A'));
    assert.ok(onHoldMail);
    assert.ok(onHoldMail.subject.startsWith('Claim On Hold'));
    assert.ok(!onHoldMail.html.includes('owner@test.com'));
    assert.ok(!onHoldMail.html.includes('alice@test.com'));

    sentEmails.length = 0;
    await apiFetch(`/api/claims/${rA.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: makeToken(owner),
    });
    await apiFetch(`/api/claims/${rA.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: makeToken(claimA),
    });
    await flushMicrotasks();

    const completedMails = sentEmails.filter((m) => m.subject.startsWith('Handover Completed'));
    assert.equal(completedMails.length, 2);
  });

  it('sends claim_rejected (no contact), cancel sends nothing, and Lost item handover_failed goes to other party only', async () => {
    setupMailSpy();
    const owner = await User.create({ name: 'LostOwner', email: 'lostowner@test.com', password: 'Password1' });
    const finder = await User.create({ name: 'Finder', email: 'finder@test.com', password: 'Password1' });
    const other = await User.create({ name: 'Other', email: 'other@test.com', password: 'Password1' });

    const lostItem = await Item.create({
      itemName: 'Lost Keys',
      description: 'Silver keys',
      type: 'Lost',
      location: 'Gate',
      date: new Date(),
      contactInfo: 'lostowner@test.com',
      handoverPoint: 'Main Gate',
      postedBy: owner._id,
    });

    const cReject = await apiFetch(`/api/claims/item/${lostItem._id}`, {
      method: 'POST',
      token: makeToken(other),
      body: { kind: 'found_report', details: 'Found keys near cafeteria.' },
    });
    const cCancel = await apiFetch(`/api/claims/item/${lostItem._id}`, {
      method: 'POST',
      token: makeToken(finder),
      body: { kind: 'found_report', details: 'Found keys at the main gate.' },
    });
    await flushMicrotasks();
    sentEmails.length = 0;

    // Reject -> no contact info
    await apiFetch(`/api/claims/${cReject.data._id}/reject`, {
      method: 'PATCH',
      token: makeToken(owner),
      body: { responseNote: 'Different keychain' },
    });
    // Cancel -> no email
    await apiFetch(`/api/claims/${cCancel.data._id}/cancel`, {
      method: 'PATCH',
      token: makeToken(finder),
    });
    await flushMicrotasks();

    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'other@test.com');
    assert.ok(!sentEmails[0].html.includes('lostowner@test.com'));

    // Re-submit by finder, approve, then owner fails handover -> only finder gets handover_failed
    const c2 = await apiFetch(`/api/claims/item/${lostItem._id}`, {
      method: 'POST',
      token: makeToken(finder),
      body: { kind: 'found_report', details: 'Found keys at the main gate.' },
    });
    await apiFetch(`/api/claims/${c2.data._id}/approve`, {
      method: 'PATCH',
      token: makeToken(owner),
    });
    await flushMicrotasks();
    sentEmails.length = 0;

    await apiFetch(`/api/claims/${c2.data._id}/fail`, {
      method: 'PATCH',
      token: makeToken(owner),
      body: { reason: 'Finder unavailable' },
    });
    await flushMicrotasks();

    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'finder@test.com');
    assert.ok(sentEmails[0].subject.startsWith('Handover Failed'));
  });

  it('respects emailNotifications=false and treats missing field as true', async () => {
    setupMailSpy();
    const owner = await User.create({
      name: 'MutedOwner',
      email: 'muted@test.com',
      password: 'Password1',
      emailNotifications: false,
    });
    const legacyClaimant = await User.create({
      name: 'LegacyUser',
      email: 'legacy@test.com',
      password: 'Password1',
    });
    await User.updateOne({ _id: legacyClaimant._id }, { $unset: { emailNotifications: 1 } });

    const item = await Item.create({
      itemName: 'Found Scarf',
      description: 'Blue wool',
      type: 'Found',
      location: 'Hall',
      date: new Date(),
      contactInfo: 'muted@test.com',
      postedBy: owner._id,
    });

    const c = await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(legacyClaimant),
      body: { kind: 'ownership', answer: 'Blue scarf with white stripes' },
    });
    await flushMicrotasks();
    // Owner opted out -> 0 emails sent
    assert.equal(sentEmails.length, 0);

    await apiFetch(`/api/claims/${c.data._id}/approve`, {
      method: 'PATCH',
      token: makeToken(owner),
    });
    await flushMicrotasks();
    // Legacy user without field -> email sent
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'legacy@test.com');
  });

  it('does not fail or delay API response when mailer throws or never resolves', async () => {
    setupMailSpy(async () => {
      throw new Error('SMTP down');
    });
    const owner = await User.create({ name: 'Owner', email: 'o1@test.com', password: 'Password1' });
    const claimant = await User.create({ name: 'Claimant', email: 'c1@test.com', password: 'Password1' });
    const item = await Item.create({
      itemName: 'Found Pen',
      description: 'Fountain pen',
      type: 'Found',
      location: 'Desk',
      date: new Date(),
      contactInfo: 'o1@test.com',
      postedBy: owner._id,
    });

    const r1 = await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(claimant),
      body: { kind: 'ownership', answer: 'Gold nib fountain pen' },
    });
    assert.equal(r1.status, 201);
    await flushMicrotasks();

    // Never-resolving mailer must not delay response
    mailMock.mock.restore();
    setupMailSpy(() => new Promise(() => {}));
    const start = Date.now();
    const r2 = await apiFetch(`/api/claims/${r1.data._id}/approve`, {
      method: 'PATCH',
      token: makeToken(owner),
    });
    const elapsed = Date.now() - start;
    assert.equal(r2.status, 200);
    assert.ok(elapsed < 1000, `Expected fast response, got ${elapsed}ms`);
  });

  it('deduplicates 5-day handover reminders and sends handover_failed on handover expiry', async () => {
    setupMailSpy();
    const owner = await User.create({ name: 'Owner', email: 'ro@test.com', password: 'Password1' });
    const claimant = await User.create({ name: 'Claimant', email: 'rc@test.com', password: 'Password1' });

    const itemReminder = await Item.create({
      itemName: 'Reminder Item',
      description: 'Desc',
      type: 'Found',
      location: 'Loc',
      date: new Date(),
      contactInfo: 'ro@test.com',
      status: 'claimed',
      postedBy: owner._id,
    });
    const itemExpired = await Item.create({
      itemName: 'Expired Handover Item',
      description: 'Desc',
      type: 'Found',
      location: 'Loc',
      date: new Date(),
      contactInfo: 'ro@test.com',
      status: 'claimed',
      postedBy: owner._id,
    });

    // 5+ days old (expires in 1 day), owner confirmed, claimant has not
    await Claim.create({
      item: itemReminder._id,
      claimant: claimant._id,
      kind: 'ownership',
      answer: 'Reminder answer text',
      status: 'approved',
      handover: {
        holderConfirmedAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    // Overdue handover
    await Claim.create({
      item: itemExpired._id,
      claimant: claimant._id,
      kind: 'ownership',
      answer: 'Expired handover answer',
      status: 'approved',
      handover: {
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    await expireOverdueClaims();
    await flushMicrotasks();

    const reminderMails = sentEmails.filter((m) => m.subject.startsWith('Handover Reminder'));
    const failedMails = sentEmails.filter((m) => m.subject.startsWith('Handover Failed'));
    assert.equal(reminderMails.length, 1);
    assert.equal(reminderMails[0].to, 'rc@test.com');
    assert.equal(failedMails.length, 2);

    // Second sweep sends nothing
    sentEmails.length = 0;
    await expireOverdueClaims();
    await flushMicrotasks();
    assert.equal(sentEmails.length, 0);
  });

  it('escapes HTML in bodies, strips CR/LF from headers, and sends nothing on 400/403/409', async () => {
    setupMailSpy();
    const owner = await User.create({ name: 'Owner', email: 'ho@test.com', password: 'Password1' });
    const xssUser = await User.create({
      name: '<script>alert(1)</script>\r\nBcc: x@y.com',
      email: 'xss@test.com',
      password: 'Password1',
    });
    const item = await Item.create({
      itemName: 'Found Notebook\r\nBcc: evil@y.com',
      description: 'Desc',
      type: 'Found',
      location: 'Loc',
      date: new Date(),
      contactInfo: 'ho@test.com',
      postedBy: owner._id,
    });

    // 400 mismatch & 403 own item -> 0 emails
    await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(xssUser),
      body: { kind: 'found_report', details: 'Wrong kind for found item' },
    });
    await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(owner),
      body: { kind: 'ownership', answer: 'Own item claim should fail' },
    });
    await flushMicrotasks();
    assert.equal(sentEmails.length, 0);

    // Valid claim -> HTML escaped and CR/LF stripped from subject
    await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: makeToken(xssUser),
      body: { kind: 'ownership', answer: 'Valid proof with <b>tags</b>' },
    });
    await flushMicrotasks();
    assert.equal(sentEmails.length, 1);
    assert.ok(!sentEmails[0].html.includes('<script>alert(1)</script>'));
    assert.ok(sentEmails[0].html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!/[\r\n]/.test(sentEmails[0].subject));

    // Also verify mailer.stripHeaderNewlines directly
    assert.ok(!/[\r\n]/.test(mailer.stripHeaderNewlines('Name\r\nBcc: x@y.com')));
  });

  it('handles GET and PATCH /api/users/me/preferences validation and auth', async () => {
    const user = await User.create({ name: 'PrefUser', email: 'pref@test.com', password: 'Password1' });
    await User.updateOne({ _id: user._id }, { $unset: { emailNotifications: 1 } });
    const token = makeToken(user);

    const noAuth = await apiFetch('/api/users/me/preferences');
    assert.equal(noAuth.status, 401);

    const getRes = await apiFetch('/api/users/me/preferences', { token });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.emailNotifications, true);

    const badStr = await apiFetch('/api/users/me/preferences', {
      method: 'PATCH',
      token,
      body: { emailNotifications: 'false' },
    });
    assert.equal(badStr.status, 400);

    const badNum = await apiFetch('/api/users/me/preferences', {
      method: 'PATCH',
      token,
      body: { emailNotifications: 0 },
    });
    assert.equal(badNum.status, 400);

    const patchRes = await apiFetch('/api/users/me/preferences', {
      method: 'PATCH',
      token,
      body: { emailNotifications: false },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.emailNotifications, false);
  });
  it('classifies provider errors, masks logs, and triggers fallback only on definite rejections', async () => {
    const prevTransport = process.env.MAIL_TRANSPORT;
    const prevFallback = process.env.MAIL_FALLBACK_TRANSPORT;
    const prevKey = process.env.RESEND_API_KEY;

    try {
      process.env.RESEND_API_KEY = 're_secret_test_key_12345';

      // Direct classifyError coverage
      assert.equal(
        mailer.classifyError({ mode: 'resend', status: 403, message: 'You can only send testing emails to your own email address' }).reason,
        'sandbox_restricted'
      );
      assert.equal(
        mailer.classifyError({ mode: 'resend', status: 403, message: 'The domain is not verified' }).reason,
        'invalid_sender'
      );
      assert.equal(
        mailer.classifyError({ mode: 'resend', status: 403, message: 'Forbidden' }).reason,
        'unknown'
      );
      assert.equal(mailer.classifyError({ mode: 'resend', status: 401, message: 'Invalid API key' }).reason, 'auth_failed');
      assert.equal(mailer.classifyError({ mode: 'resend', status: 429, message: 'Too many requests' }).reason, 'rate_limited');
      assert.equal(mailer.classifyError({ mode: 'smtp', code: 'ETIMEDOUT', message: 'Mail send timed out' }).reason, 'timeout');
      assert.equal(mailer.classifyError({ mode: 'smtp', code: 'ECONNREFUSED', message: 'connect ECONNREFUSED' }).reason, 'network');

      // Fallback on sandbox_restricted -> triggers console once; logs contain no body/token/key/full email
      process.env.MAIL_TRANSPORT = 'resend';
      process.env.MAIL_FALLBACK_TRANSPORT = 'console';

      const resendMock = require('node:test').mock.method(mailer.internals, 'sendViaResend', async () => {
        const err = new Error('You can only send testing emails to your own email address');
        err.status = 403;
        throw err;
      });

      const logs = [];
      const logSpy = require('node:test').mock.method(console, 'log', (...args) => logs.push(args.join(' ')));
      const errSpy = require('node:test').mock.method(console, 'error', (...args) => logs.push(args.join(' ')));

      const resFallback = await mailer.sendMail({
        to: 'alice@example.com',
        subject: 'Secret Subject',
        html: '<p>https://app.test/#/reset-password?token=SECRET_TOKEN</p>',
        text: 'SECRET_BODY_TEXT',
      });
      assert.equal(resFallback.ok, true);
      assert.equal(resFallback.transport, 'console');
      assert.equal(resendMock.mock.callCount(), 1);

      const joined = logs.join('\\n');
      assert.ok(!joined.includes('re_secret_test_key_12345'));
      assert.ok(!joined.includes('SECRET_TOKEN'));
      assert.ok(!joined.includes('SECRET_BODY_TEXT'));
      assert.ok(!joined.includes('alice@example.com'));
      assert.ok(joined.includes('a***@example.com'));

      resendMock.mock.restore();
      logSpy.mock.restore();
      errSpy.mock.restore();

      // Fallback cases for invalid_sender and auth_failed must each trigger fallback once
      for (const fbCase of [
        { status: 422, message: 'Invalid sender', expected: 'invalid_sender' },
        { status: 401, message: 'Invalid API key', expected: 'auth_failed' },
      ]) {
        const rMock = require('node:test').mock.method(mailer.internals, 'sendViaResend', async () => {
          const e = new Error(fbCase.message);
          e.status = fbCase.status;
          throw e;
        });
        const smtpMock = require('node:test').mock.method(mailer.internals, 'sendViaSmtp', async () => {});
        process.env.MAIL_FALLBACK_TRANSPORT = 'smtp';

        const out = await mailer.sendMail({
          to: 'fb@example.com',
          subject: 'Fallback Test',
          text: 'Body',
          html: '<p>Body</p>',
        });
        assert.equal(out.ok, true);
        assert.equal(out.transport, 'smtp');
        assert.equal(smtpMock.mock.callCount(), 1);

        rMock.mock.restore();
        smtpMock.mock.restore();
      }

      // Non-fallback cases: timeout, network, rate_limited, unknown must NOT call fallback
      for (const nonFallback of [
        { code: 'ETIMEDOUT', message: 'Mail send timed out', expected: 'timeout' },
        { code: 'ECONNREFUSED', message: 'connect ECONNREFUSED', expected: 'network' },
        { status: 429, message: 'Too many requests', expected: 'rate_limited' },
        { status: 403, message: 'Forbidden', expected: 'unknown' },
      ]) {
        const rMock = require('node:test').mock.method(mailer.internals, 'sendViaResend', async () => {
          const e = new Error(nonFallback.message);
          if (nonFallback.status) e.status = nonFallback.status;
          if (nonFallback.code) e.code = nonFallback.code;
          throw e;
        });
        const smtpMock = require('node:test').mock.method(mailer.internals, 'sendViaSmtp', async () => {});
        process.env.MAIL_FALLBACK_TRANSPORT = 'smtp';

        const out = await mailer.sendMail({
          to: 'bob@example.com',
          subject: 'Test',
          text: 'Body',
          html: '<p>Body</p>',
        });
        assert.equal(out.ok, false);
        assert.equal(out.reason, nonFallback.expected);
        assert.equal(smtpMock.mock.callCount(), 0);

        rMock.mock.restore();
        smtpMock.mock.restore();
      }
    } finally {
      if (prevTransport === undefined) delete process.env.MAIL_TRANSPORT;
      else process.env.MAIL_TRANSPORT = prevTransport;
      if (prevFallback === undefined) delete process.env.MAIL_FALLBACK_TRANSPORT;
      else process.env.MAIL_FALLBACK_TRANSPORT = prevFallback;
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
    }
  });

  it('applies MAIL_DEV_REDIRECT_TO once in dev, ignores in prod, and rejects invalid values', async () => {
    const prevTransport = process.env.MAIL_TRANSPORT;
    const prevRedirect = process.env.MAIL_DEV_REDIRECT_TO;
    const prevFallback = process.env.MAIL_FALLBACK_TRANSPORT;
    const prevEnv = process.env.NODE_ENV;

    try {
      process.env.MAIL_TRANSPORT = 'resend';
      process.env.MAIL_FALLBACK_TRANSPORT = 'smtp';
      process.env.NODE_ENV = 'development';
      process.env.MAIL_DEV_REDIRECT_TO = 'devbox@example.com';

      const rMock = require('node:test').mock.method(mailer.internals, 'sendViaResend', async () => {
        const e = new Error('You can only send testing emails to your own email address');
        e.status = 403;
        throw e;
      });
      const capturedSmtp = [];
      const sMock = require('node:test').mock.method(mailer.internals, 'sendViaSmtp', async (p) => {
        capturedSmtp.push(p);
      });

      const res = await mailer.sendMail({
        to: 'realuser@example.com',
        subject: 'Hello',
        text: 'Hi',
        html: '<p>Hi</p>',
      });
      assert.equal(res.ok, true);
      assert.equal(capturedSmtp.length, 1);
      assert.equal(capturedSmtp[0].to, 'devbox@example.com');
      // Prefix applied exactly once, even after fallback
      assert.equal(capturedSmtp[0].subject, '[to: r***@example.com] Hello');

      rMock.mock.restore();
      sMock.mock.restore();

      // In production, redirect is ignored
      process.env.NODE_ENV = 'production';
      const prodCaptured = [];
      const pMock = require('node:test').mock.method(mailer.internals, 'sendViaResend', async (p) => {
        prodCaptured.push(p);
      });
      await mailer.sendMail({ to: 'realuser@example.com', subject: 'Prod', text: 'Hi', html: '<p>Hi</p>' });
      assert.equal(prodCaptured[0].to, 'realuser@example.com');
      assert.equal(prodCaptured[0].subject, 'Prod');
      pMock.mock.restore();

      // Invalid CR/LF or multi-address redirect values are rejected
      process.env.NODE_ENV = 'development';
      for (const bad of ['a@b.com\r\nBcc: x@y.com', 'a@b.com, c@d.com']) {
        process.env.MAIL_DEV_REDIRECT_TO = bad;
        const badCaptured = [];
        const bMock = require('node:test').mock.method(mailer.internals, 'sendViaResend', async (p) => {
          badCaptured.push(p);
        });
        await mailer.sendMail({ to: 'realuser@example.com', subject: 'Safe', text: 'Hi', html: '<p>Hi</p>' });
        assert.equal(badCaptured[0].to, 'realuser@example.com');
        bMock.mock.restore();
      }
    } finally {
      if (prevTransport === undefined) delete process.env.MAIL_TRANSPORT;
      else process.env.MAIL_TRANSPORT = prevTransport;
      if (prevRedirect === undefined) delete process.env.MAIL_DEV_REDIRECT_TO;
      else process.env.MAIL_DEV_REDIRECT_TO = prevRedirect;
      if (prevFallback === undefined) delete process.env.MAIL_FALLBACK_TRANSPORT;
      else process.env.MAIL_FALLBACK_TRANSPORT = prevFallback;
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });
});
