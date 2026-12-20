require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Item = require('../models/Item');
const User = require('../models/User');
const Claim = require('../models/Claim');

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run seed script when NODE_ENV=production');
  process.exit(1);
}

const SEED_TAG = '[SEED]';
const SAMPLE_NAMES = [
  'Black Leather Wallet', 'Blue Water Bottle', 'Silver House Keys', 'AirPods Pro Case',
  'Calculus Textbook', 'Red Hoodie', 'Student ID Card', 'Casio Scientific Calculator',
  'Laptop Charger USB-C', 'Prescription Glasses', 'Umbrella Navy Blue', 'Spiral Notebook',
  'Smartwatch Band', 'Canvas Backpack', 'Metal Keychain', 'Wireless Mouse',
];
const LOCATIONS = [
  'Central Library', 'Block A Lobby', 'Main Cafeteria', 'Auditorium',
  'Sports Complex', 'Engineering Lab 2', 'Hostel Gate', 'Parking Lot B',
];
const TYPES = ['Lost', 'Found'];
const STATUSES = ['open', 'open', 'open', 'claimed', 'returned'];

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  if (process.argv.includes('--clear')) {
    const seededItems = await Item.find({ description: new RegExp('^\\[SEED\\]') }).select('_id').lean();
    const seededIds = seededItems.map((i) => i._id);
    const claimRes = await Claim.deleteMany({ item: { $in: seededIds } });
    const res = await Item.deleteMany({ _id: { $in: seededIds } });
    console.log(`Cleared ${res.deletedCount} seeded items and ${claimRes.deletedCount} seeded claims.`);
    await mongoose.disconnect();
    return;
  }

  let seedUser = await User.findOne({ email: 'seed@campus.local' });
  if (!seedUser) {
    seedUser = await User.create({
      name: 'Campus Seed User',
      email: 'seed@campus.local',
      password: 'SeedPassword123!',
    });
  }

  const now = Date.now();
  const docs = Array.from({ length: 60 }, (_, i) => {
    const name = SAMPLE_NAMES[i % SAMPLE_NAMES.length];
    const location = LOCATIONS[i % LOCATIONS.length];
    const type = TYPES[i % TYPES.length];
    const status = STATUSES[i % STATUSES.length];
    const dayOffset = i * 86400000;
    const itemDate = new Date(now - dayOffset);

    return {
      itemName: `${name} #${i + 1}`,
      description: `${SEED_TAG} Sample ${type.toLowerCase()} item reported near ${location}.`,
      type,
      status,
      location,
      date: itemDate,
      contactInfo: 'seed@campus.local',
      postedBy: seedUser._id,
      createdAt: itemDate,
    };
  });

  const insertedItems = await Item.insertMany(docs);
  console.log(`Inserted ${insertedItems.length} seeded items.`);

  let claimantUser = await User.findOne({ email: 'claimant.seed@campus.local' });
  if (!claimantUser) {
    claimantUser = await User.create({
      name: 'Seed Claimant',
      email: 'claimant.seed@campus.local',
      password: 'SeedPassword123!',
    });
  }

  const openFound = insertedItems.find((i) => i.type === 'Found' && i.status === 'open');
  const claimedItem = insertedItems.find((i) => i.status === 'claimed');
  const returnedItem = insertedItems.find((i) => i.status === 'returned');
  const extraOpen = insertedItems.find((i) => i.status === 'open' && i._id !== openFound?._id);

  const demoClaims = [];
  if (openFound) {
    demoClaims.push({
      item: openFound._id,
      claimant: claimantUser._id,
      kind: 'ownership',
      answer: 'Demo pending verification answer for seeded found item.',
      status: 'pending',
      history: [{ status: 'pending', at: new Date(), by: claimantUser._id }],
    });
  }
  if (claimedItem) {
    demoClaims.push({
      item: claimedItem._id,
      claimant: claimantUser._id,
      kind: claimedItem.type === 'Found' ? 'ownership' : 'found_report',
      ...(claimedItem.type === 'Found'
        ? { answer: 'Demo approved answer awaiting second confirmation.' }
        : { details: 'Demo approved found report awaiting second confirmation.' }),
      status: 'approved',
      respondedAt: new Date(),
      handover: {
        holderConfirmedAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
      history: [
        { status: 'pending', at: new Date(Date.now() - 86400000), by: claimantUser._id },
        { status: 'approved', at: new Date(), by: seedUser._id },
      ],
    });
  }
  if (returnedItem) {
    demoClaims.push({
      item: returnedItem._id,
      claimant: claimantUser._id,
      kind: returnedItem.type === 'Found' ? 'ownership' : 'found_report',
      ...(returnedItem.type === 'Found'
        ? { answer: 'Demo completed handover claim answer.' }
        : { details: 'Demo completed handover found report.' }),
      status: 'completed',
      respondedAt: new Date(Date.now() - 86400000),
      handover: {
        holderConfirmedAt: new Date(Date.now() - 43200000),
        claimantConfirmedAt: new Date(),
        expiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      },
      history: [
        { status: 'pending', at: new Date(Date.now() - 172800000), by: claimantUser._id },
        { status: 'approved', at: new Date(Date.now() - 86400000), by: seedUser._id },
        { status: 'completed', at: new Date(), by: claimantUser._id },
      ],
    });
  }
  if (extraOpen) {
    demoClaims.push({
      item: extraOpen._id,
      claimant: claimantUser._id,
      kind: extraOpen.type === 'Found' ? 'ownership' : 'found_report',
      ...(extraOpen.type === 'Found'
        ? { answer: 'Demo expired claim answer.' }
        : { details: 'Demo expired found report.' }),
      status: 'expired',
      expiresAt: new Date(Date.now() - 86400000),
      history: [
        { status: 'pending', at: new Date(Date.now() - 15 * 86400000), by: claimantUser._id },
        { status: 'expired', at: new Date(Date.now() - 86400000) },
      ],
    });
  }
  if (demoClaims.length > 0) {
    await Claim.insertMany(demoClaims);
    console.log(`Inserted ${demoClaims.length} demo claims.`);
  }
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
