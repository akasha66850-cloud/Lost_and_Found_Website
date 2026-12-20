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

const User = require('../models/User');
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const dashboardRoutes = require('../routes/dashboard');
const itemRoutes = require('../routes/items');
const userRoutes = require('../routes/users');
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
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
};

describe('Dashboard Stats, My Items & User Preferences', () => {
  before(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([
      User.deleteMany({}),
      Item.deleteMany({}),
      Claim.deleteMany({}),
    ]);

    const app = express();
    app.use(express.json());
    app.use('/api/dashboard', dashboardRoutes);
    app.use('/api/items', itemRoutes);
    app.use('/api/users', userRoutes);
    app.use('/api', notFoundHandler);
    app.use(errorHandler);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Item.deleteMany({}),
      Claim.deleteMany({}),
    ]);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('returns zeroed stats on empty DB and rejects invalid months', async () => {
    const user = await User.create({ name: 'Alice', email: 'alice@test.edu', password: 'Password123!' });
    const token = makeToken(user);

    const res = await apiFetch('/api/dashboard/stats?months=6', { token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.totals, { total: 0, lost: 0, found: 0, returned: 0 });
    assert.equal(res.body.recoveryRate, 0);
    assert.equal(res.body.monthlyTrends.length, 6);

    const bad = await apiFetch('/api/dashboard/stats?months=5', { token });
    assert.equal(bad.status, 400);
  });

  it('computes real totals, statusBreakdown, topLocations, and pendingClaimsCount', async () => {
    const owner = await User.create({ name: 'Owner', email: 'owner@test.edu', password: 'Password123!' });
    const claimant = await User.create({ name: 'Claimant', email: 'claim@test.edu', password: 'Password123!' });
    const token = makeToken(owner);

    const [i1, i2, i3] = await Item.create([
      { itemName: 'Wallet', description: 'Black leather', type: 'Lost', location: 'Library', date: new Date(), contactInfo: 'a@b.c', status: 'open', postedBy: owner._id },
      { itemName: 'Keys', description: 'Silver ring', type: 'Found', location: 'Library', date: new Date(), contactInfo: 'a@b.c', status: 'claimed', postedBy: owner._id },
      { itemName: 'ID Card', description: 'Student card', type: 'Found', location: 'Cafeteria', date: new Date(), contactInfo: 'a@b.c', status: 'returned', postedBy: claimant._id },
    ]);

    await Claim.create([
      { item: i2._id, claimant: claimant._id, kind: 'ownership', answer: 'Has blue tag on it', status: 'pending' },
      { item: i3._id, claimant: owner._id, kind: 'ownership', answer: 'My student ID card', status: 'completed' },
    ]);

    const res = await apiFetch('/api/dashboard/stats?months=3', { token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.totals, { total: 3, lost: 1, found: 2, returned: 1 });
    assert.deepEqual(res.body.statusBreakdown, { open: 1, claimed: 1, returned: 1 });
    assert.equal(res.body.pendingClaimsCount, 1);
    assert.equal(res.body.monthlyTrends.length, 3);
    assert.equal(res.body.topLocations[0].location, 'Library');
    assert.equal(res.body.topLocations[0].count, 2);
    assert.equal(res.body.recentHandovers.length, 1);
  });

  it('GET /api/items/mine returns user items with claimsReceivedCount', async () => {
    const owner = await User.create({ name: 'Owner', email: 'owner2@test.edu', password: 'Password123!' });
    const other = await User.create({ name: 'Other', email: 'other2@test.edu', password: 'Password123!' });
    const token = makeToken(owner);

    const mine = await Item.create({
      itemName: 'Laptop Charger',
      description: 'USB-C 65W',
      type: 'Found',
      location: 'Lab 2',
      date: new Date(),
      contactInfo: 'owner2@test.edu',
      postedBy: owner._id,
    });
    await Item.create({
      itemName: 'Notebook',
      description: 'Spiral',
      type: 'Lost',
      location: 'Hall',
      date: new Date(),
      contactInfo: 'other2@test.edu',
      postedBy: other._id,
    });

    await Claim.create({
      item: mine._id,
      claimant: other._id,
      kind: 'ownership',
      answer: 'Lenovo 65W charger with sticker',
      status: 'pending',
    });

    const res = await apiFetch('/api/items/mine', { token });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].itemName, 'Laptop Charger');
    assert.equal(res.body[0].claimsReceivedCount, 1);
    assert.equal(res.body[0].pendingClaimsCount, 1);
  });

  it('supports granular notification preferences and PATCH /api/users/me', async () => {
    const user = await User.create({ name: 'Old Name', email: 'prefs@test.edu', password: 'Password123!' });
    const token = makeToken(user);

    const p1 = await apiFetch('/api/users/me/preferences', {
      method: 'PATCH',
      token,
      body: { preferences: { claimReceived: false, matchingItems: false } },
    });
    assert.equal(p1.status, 200);
    assert.equal(p1.body.preferences.claimReceived, false);
    assert.equal(p1.body.preferences.matchingItems, false);
    assert.equal(p1.body.preferences.claimDecision, true);

    const u1 = await apiFetch('/api/users/me', {
      method: 'PATCH',
      token,
      body: { name: '<b>New Name</b>' },
    });
    assert.equal(u1.status, 200);
    assert.equal(u1.body.name, 'New Name');
  });
});
