require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

process.env.MAIL_TRANSPORT = 'console';
const TEST_MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/lostfound_test';

if (TEST_MONGO_URI === process.env.MONGO_URI) {
  throw new Error('SAFETY CHECK: TEST_MONGO_URI must not equal MONGO_URI');
}

// Mock Cloudinary helper before requiring routes so no network calls occur
const deletedPublicIds = [];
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
    deleteImage: async (publicId) => {
      if (publicId) deletedPublicIds.push(publicId);
    },
  },
};

const User = require('../models/User');
const Item = require('../models/Item');
const Claim = require('../models/Claim');
const itemRoutes = require('../routes/items');
const claimRoutes = require('../routes/claims');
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

describe('Verified Handover Claim Workflow', () => {
  let owner;
  let claimantA;
  let claimantB;
  let ownerToken;
  let tokenA;
  let tokenB;

  before(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await Promise.all([User.deleteMany({}), Item.deleteMany({}), Claim.deleteMany({})]);

    const app = express();
    app.use(express.json());
    app.use('/api/items', itemRoutes);
    app.use('/api/claims', claimRoutes);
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
    deletedPublicIds.length = 0;
    await Promise.all([User.deleteMany({}), Item.deleteMany({}), Claim.deleteMany({})]);
  });

  const seedUsers = async () => {
    owner = await User.create({ name: 'Owner User', email: 'owner@test.com', password: 'Password1' });
    claimantA = await User.create({ name: 'Claimant A', email: 'claima@test.com', password: 'Password1' });
    claimantB = await User.create({ name: 'Claimant B', email: 'claimb@test.com', password: 'Password1' });
    ownerToken = makeToken(owner);
    tokenA = makeToken(claimantA);
    tokenB = makeToken(claimantB);
  };

  it('enforces kind/type match, ownership, open status, and attempt limits', async () => {
    await seedUsers();

    const foundItem = await Item.create({
      itemName: 'Found Wallet',
      description: 'Black leather wallet',
      type: 'Found',
      location: 'Library',
      date: new Date(),
      contactInfo: 'owner@test.com',
      verificationQuestion: 'What initials are inside?',
      verificationAnswer: 'A.P.',
      handoverPoint: 'Security Desk',
      postedBy: owner._id,
    });

    // kind/type mismatch -> 400
    const mismatch = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'found_report', details: 'I found this item near the gate.' },
    });
    assert.equal(mismatch.status, 400);

    // Own item -> 403
    const own = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: ownerToken,
      body: { kind: 'ownership', answer: 'Initials A.P. are inside the wallet' },
    });
    assert.equal(own.status, 403);

    // Valid claim -> 201
    const c1 = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'ownership', answer: 'Initials A.P. are inside the wallet' },
    });
    assert.equal(c1.status, 201);

    // Reject and submit 2nd attempt -> allowed; 3rd attempt -> 429
    await apiFetch(`/api/claims/${c1.data._id}/reject`, { method: 'PATCH', token: ownerToken });
    const c2 = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'ownership', answer: 'Second attempt with more details' },
    });
    assert.equal(c2.status, 201);
    await apiFetch(`/api/claims/${c2.data._id}/reject`, { method: 'PATCH', token: ownerToken });

    const c3 = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'ownership', answer: 'Third attempt should be blocked' },
    });
    assert.equal(c3.status, 429);

    // Max 5 pending claims per user overall
    const otherItems = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        Item.create({
          itemName: `Lost Book ${idx}`,
          description: 'Textbook',
          type: 'Lost',
          location: 'Hall',
          date: new Date(),
          contactInfo: 'owner@test.com',
          postedBy: owner._id,
        })
      )
    );
    for (let i = 0; i < 5; i++) {
      const r = await apiFetch(`/api/claims/item/${otherItems[i]._id}`, {
        method: 'POST',
        token: tokenB,
        body: { kind: 'found_report', details: 'Found it on the second floor desk.' },
      });
      assert.equal(r.status, 201);
    }
    const extraItem = await Item.create({
      itemName: 'Lost Keys',
      description: 'Silver keys',
      type: 'Lost',
      location: 'Gate',
      date: new Date(),
      contactInfo: 'owner@test.com',
      postedBy: owner._id,
    });
    const overMaxPending = await apiFetch(`/api/claims/item/${extraItem._id}`, {
      method: 'POST',
      token: tokenB,
      body: { kind: 'found_report', details: 'Found these keys near the main gate.' },
    });
    assert.equal(overMaxPending.status, 429);

    // Non-open item -> 409
    await Item.updateOne({ _id: foundItem._id }, { $set: { status: 'claimed' } });
    const nonOpen = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenB,
      body: { kind: 'ownership', answer: 'Claiming an already claimed item' },
    });
    assert.equal(nonOpen.status, 409);
  });

  it('never leaks verificationAnswer or public verificationQuestion, and gates contact info', async () => {
    await seedUsers();

    // POST /api/items must strip verificationAnswer from response
    const created = await apiFetch('/api/items', {
      method: 'POST',
      token: ownerToken,
      body: {
        itemName: 'Found Phone',
        description: 'Blue case',
        type: 'Found',
        location: 'Lab',
        date: new Date().toISOString().slice(0, 10),
        contactInfo: 'owner@test.com',
        verificationQuestion: 'What is the lockscreen wallpaper?',
        verificationAnswer: 'Golden retriever dog',
        handoverPoint: 'Block B Desk',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.verificationAnswer, undefined);

    // Public GET /api/items and GET /api/items/:id hide both question & answer
    const list = await apiFetch('/api/items');
    assert.equal(list.data[0].verificationQuestion, undefined);
    assert.equal(list.data[0].verificationAnswer, undefined);

    const detail = await apiFetch(`/api/items/${created.data._id}`);
    assert.equal(detail.data.verificationQuestion, undefined);
    assert.equal(detail.data.verificationAnswer, undefined);

    // GET /api/items/:id/verification returns ONLY verificationQuestion
    const qRes = await apiFetch(`/api/items/${created.data._id}/verification`, {
      token: tokenA,
    });
    assert.equal(qRes.status, 200);
    assert.equal(qRes.data.verificationQuestion, 'What is the lockscreen wallpaper?');
    assert.equal(qRes.data.verificationAnswer, undefined);

    // Submit claim -> pending: no contactInfo, no claimant email
    const claimRes = await apiFetch(`/api/claims/item/${created.data._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'ownership', answer: 'Golden retriever dog on lockscreen' },
    });
    assert.equal(claimRes.status, 201);

    const minePending = await apiFetch('/api/claims/mine', { token: tokenA });
    assert.equal(minePending.data[0].item.contactInfo, undefined);
    assert.equal(minePending.data[0].item.handoverPoint, undefined);

    const receivedPending = await apiFetch('/api/claims/received', { token: ownerToken });
    assert.equal(receivedPending.data[0].claimant.email, undefined);
    assert.equal(receivedPending.data[0].item.expectedAnswer, 'Golden retriever dog');

    // Approve -> both sides get contact info
    await apiFetch(`/api/claims/${claimRes.data._id}/approve`, {
      method: 'PATCH',
      token: ownerToken,
    });
    const mineApproved = await apiFetch('/api/claims/mine', { token: tokenA });
    assert.equal(mineApproved.data[0].item.contactInfo, 'owner@test.com');
    assert.equal(mineApproved.data[0].item.handoverPoint, 'Block B Desk');

    const receivedApproved = await apiFetch('/api/claims/received', { token: ownerToken });
    assert.equal(receivedApproved.data[0].claimant.email, 'claima@test.com');
  });

  it('queues pending claims on approve and allows only one concurrent approval to win', async () => {
    await seedUsers();
    const item = await Item.create({
      itemName: 'Found Watch',
      description: 'Silver strap',
      type: 'Found',
      location: 'Gym',
      date: new Date(),
      contactInfo: 'owner@test.com',
      postedBy: owner._id,
    });

    const cA = await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'ownership', answer: 'Scratch on the back case' },
    });
    const cB = await apiFetch(`/api/claims/item/${item._id}`, {
      method: 'POST',
      token: tokenB,
      body: { kind: 'ownership', answer: 'Engraved initials on clasp' },
    });

    const [r1, r2] = await Promise.all([
      apiFetch(`/api/claims/${cA.data._id}/approve`, { method: 'PATCH', token: ownerToken }),
      apiFetch(`/api/claims/${cB.data._id}/approve`, { method: 'PATCH', token: ownerToken }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const remainingPending = await Claim.countDocuments({ item: item._id, status: 'pending' });
    assert.equal(remainingPending, 1);
  });

  it('handles two-sided handover for Found and Lost items, and fail reopens item for next claim', async () => {
    await seedUsers();
    const foundItem = await Item.create({
      itemName: 'Found Earbuds',
      description: 'White case',
      type: 'Found',
      location: 'Cafeteria',
      date: new Date(),
      contactInfo: 'owner@test.com',
      postedBy: owner._id,
    });

    const cA = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'ownership', answer: 'Sticker inside the lid' },
    });
    const cB = await apiFetch(`/api/claims/item/${foundItem._id}`, {
      method: 'POST',
      token: tokenB,
      body: { kind: 'ownership', answer: 'Serial number ends in 99' },
    });

    await apiFetch(`/api/claims/${cA.data._id}/approve`, { method: 'PATCH', token: ownerToken });

    // Single confirmation does not complete
    const h1 = await apiFetch(`/api/claims/${cA.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: ownerToken,
    });
    assert.equal(h1.status, 200);
    assert.equal(h1.data.claim.status, 'approved');

    // Duplicate confirmation by same side -> 409
    const h1Dup = await apiFetch(`/api/claims/${cA.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: ownerToken,
    });
    assert.equal(h1Dup.status, 409);

    // Fail handover -> item reopens, second queued claim can now be approved
    const failRes = await apiFetch(`/api/claims/${cA.data._id}/fail`, {
      method: 'PATCH',
      token: tokenA,
      body: { reason: 'No show at desk' },
    });
    assert.equal(failRes.status, 200);
    assert.equal(failRes.data.claim.status, 'failed');
    assert.equal(failRes.data.item.status, 'open');

    // Approve B and complete both-sided handover on Found item
    const appB = await apiFetch(`/api/claims/${cB.data._id}/approve`, {
      method: 'PATCH',
      token: ownerToken,
    });
    assert.equal(appB.status, 200);

    await apiFetch(`/api/claims/${cB.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: ownerToken,
    });
    const compFound = await apiFetch(`/api/claims/${cB.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: tokenB,
    });
    assert.equal(compFound.status, 200);
    assert.equal(compFound.data.claim.status, 'completed');
    assert.equal(compFound.data.item.status, 'returned');

    // Lost item: claimant = holder, owner = receiver
    const lostItem = await Item.create({
      itemName: 'Lost Bag',
      description: 'Red backpack',
      type: 'Lost',
      location: 'Bus Stop',
      date: new Date(),
      contactInfo: 'owner@test.com',
      postedBy: owner._id,
    });
    const lostClaim = await apiFetch(`/api/claims/item/${lostItem._id}`, {
      method: 'POST',
      token: tokenA,
      body: { kind: 'found_report', details: 'Found your red backpack at the bus stop.' },
    });
    await apiFetch(`/api/claims/${lostClaim.data._id}/approve`, {
      method: 'PATCH',
      token: ownerToken,
    });
    const lostStep1 = await apiFetch(`/api/claims/${lostClaim.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: tokenA,
    });
    assert.equal(lostStep1.data.claim.status, 'approved');
    const lostStep2 = await apiFetch(`/api/claims/${lostClaim.data._id}/confirm-handover`, {
      method: 'PATCH',
      token: ownerToken,
    });
    assert.equal(lostStep2.data.claim.status, 'completed');
    assert.equal(lostStep2.data.item.status, 'returned');
  });

  it('idempotently expires pending claims and fails overdue handovers', async () => {
    await seedUsers();
    const item1 = await Item.create({
      itemName: 'Old Pending Item',
      description: 'Desc',
      type: 'Found',
      location: 'Loc',
      date: new Date(),
      contactInfo: 'owner@test.com',
      postedBy: owner._id,
    });
    const item2 = await Item.create({
      itemName: 'Overdue Handover Item',
      description: 'Desc',
      type: 'Found',
      location: 'Loc',
      date: new Date(),
      contactInfo: 'owner@test.com',
      status: 'claimed',
      postedBy: owner._id,
    });

    await Claim.create({
      item: item1._id,
      claimant: claimantA._id,
      kind: 'ownership',
      answer: 'Expired pending answer',
      proofImage: { url: 'https://example.com/1.jpg', publicId: 'lost-found/exp1' },
      status: 'pending',
      expiresAt: new Date(Date.now() - 1000),
    });
    await Claim.create({
      item: item2._id,
      claimant: claimantB._id,
      kind: 'ownership',
      answer: 'Overdue handover answer',
      proofImage: { url: 'https://example.com/2.jpg', publicId: 'lost-found/exp2' },
      status: 'approved',
      handover: { expiresAt: new Date(Date.now() - 1000) },
    });

    const first = await expireOverdueClaims();
    assert.deepEqual(first, { expiredCount: 1, failedCount: 1 });
    assert.ok(deletedPublicIds.includes('lost-found/exp1'));
    assert.ok(deletedPublicIds.includes('lost-found/exp2'));

    const reopened = await Item.findById(item2._id).lean();
    assert.equal(reopened.status, 'open');

    // Second run changes nothing
    const second = await expireOverdueClaims();
    assert.deepEqual(second, { expiredCount: 0, failedCount: 0 });
  });

  it('supports legacy claims without kind/answer/details and blocks deprecated /returned', async () => {
    await seedUsers();
    const legacyItem = await Item.create({
      itemName: 'Legacy Item',
      description: 'Old doc',
      type: 'Found',
      location: 'Hall',
      date: new Date(),
      contactInfo: 'owner@test.com',
      postedBy: owner._id,
    });
    await Claim.create({
      item: legacyItem._id,
      claimant: claimantA._id,
      message: 'Legacy proof message from older version',
      status: 'pending',
    });

    const mine = await apiFetch('/api/claims/mine', { token: tokenA });
    assert.equal(mine.status, 200);
    assert.equal(mine.data[0].kind, 'ownership');
    assert.equal(mine.data[0].answer, 'Legacy proof message from older version');

    const deprecated = await apiFetch(`/api/items/${legacyItem._id}/returned`, {
      method: 'PATCH',
      token: ownerToken,
    });
    assert.equal(deprecated.status, 410);
  });
});
