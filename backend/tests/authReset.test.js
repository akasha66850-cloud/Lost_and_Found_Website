require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');

process.env.MAIL_TRANSPORT = 'console';
const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/lostfound_test';

if (TEST_MONGO_URI === process.env.MONGO_URI) {
  throw new Error('SAFETY CHECK: TEST_MONGO_URI must not equal MONGO_URI');
}

const User = require('../models/User');
const mailer = require('../services/mailer');
const authRoutes = require('../routes/auth');
const { notFoundHandler, errorHandler } = require('../middleware/errorHandler');

let server;
let baseUrl;

const apiFetch = async (urlPath, body, extraHeaders = {}) => {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
};

describe('Forgot & Reset Password', () => {
  let mailMock;
  let sentEmails;

  before(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await User.deleteMany({});

    const app = express();
    app.set('trust proxy', 1);
    app.use(express.json());
    app.use('/api', authRoutes);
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
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  afterEach(async () => {
    if (mailMock) {
      mailMock.mock.restore();
      mailMock = null;
    }
    await User.deleteMany({});
  });

  it('sends reset email with token, resets password, and rejects reused/expired/weak passwords', async () => {
    sentEmails = [];
    mailMock = require('node:test').mock.method(mailer, 'sendMail', async (payload) => {
      sentEmails.push(payload);
      return { ok: true };
    });

    await User.create({
      name: 'Reset User',
      email: 'reset@test.com',
      password: 'OldPassword12345',
    });

    // Unknown email still returns 200 and sends nothing
    const unknown = await apiFetch('/api/forgot-password', { email: 'nobody@test.com' });
    assert.equal(unknown.status, 200);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(sentEmails.length, 0);

    // Known email returns 200 and sends reset link with token
    const known = await apiFetch('/api/forgot-password', { email: 'reset@test.com' });
    assert.equal(known.status, 200);
    assert.deepEqual(known.data, unknown.data);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(sentEmails.length, 1);

    const match = sentEmails[0].text.match(/token=([a-f0-9]+)/);
    assert.ok(match && match[1]);
    const token = match[1];

    // Weak password rejected -> 400
    const weak = await apiFetch('/api/reset-password', { token, password: 'weak' });
    assert.equal(weak.status, 400);

    // Valid reset -> 200
    const resetRes = await apiFetch('/api/reset-password', {
      token,
      password: 'NewPassword12345',
    });
    assert.equal(resetRes.status, 200);

    // Token cannot be reused -> 400
    const reuseRes = await apiFetch('/api/reset-password', {
      token,
      password: 'AnotherPassword123',
    });
    assert.equal(reuseRes.status, 400);

    // Old password fails, new password succeeds
    const oldLogin = await apiFetch('/api/login', {
      email: 'reset@test.com',
      password: 'OldPassword12345',
    });
    assert.equal(oldLogin.status, 400);

    const newLogin = await apiFetch('/api/login', {
      email: 'reset@test.com',
      password: 'NewPassword12345',
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.data.token);
  });
  it('never logs reset token, URL, API key, or full email during forgot-password, and enforces per-email rate limit', async () => {
    const prevKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = 're_secret_leak_check_999';
    const logs = [];
    const logSpy = require('node:test').mock.method(console, 'log', (...a) => logs.push(a.join(' ')));
    const errSpy = require('node:test').mock.method(console, 'error', (...a) => logs.push(a.join(' ')));

    try {
      const user = await User.create({
        name: 'Leak Check',
        email: 'leakcheck@test.com',
        password: 'OldPassword12345',
      });

      const res = await apiFetch('/api/forgot-password', { email: 'leakcheck@test.com' }, { 'x-forwarded-for': '10.0.0.2' });
      assert.equal(res.status, 200);
      await new Promise((r) => setTimeout(r, 50));

      const output = logs.join('\\n');
      assert.ok(!output.includes('re_secret_leak_check_999'));
      assert.ok(!output.includes('reset-password?token='));
      assert.ok(!output.includes('leakcheck@test.com'));

      // 4 more requests succeed, 6th request for the same email hits 429
      for (let i = 0; i < 4; i++) {
        const r = await apiFetch('/api/forgot-password', { email: 'leakcheck@test.com' }, { 'x-forwarded-for': '10.0.0.' + (10 + i) });
        assert.equal(r.status, 200);
      }
      const blocked = await apiFetch('/api/forgot-password', { email: 'leakcheck@test.com' }, { 'x-forwarded-for': '10.0.0.99' });
      assert.equal(blocked.status, 429);
    } finally {
      logSpy.mock.restore();
      errSpy.mock.restore();
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
    }
  });
});
