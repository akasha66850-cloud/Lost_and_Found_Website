require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Claim = require('../models/Claim');
const Item = require('../models/Item');

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const returnedItems = await Item.find({ status: 'returned' }).select('_id').lean();
  const returnedIds = returnedItems.map((i) => i._id);

  const resCompleted = await Claim.updateMany(
    { item: { $in: returnedIds }, status: 'approved' },
    { $set: { status: 'completed' } }
  );

  const resKind = await Claim.updateMany(
    { kind: { $exists: false } },
    { $set: { kind: 'ownership' } }
  );

  console.log(`Migrated ${resCompleted.modifiedCount} approved claims on returned items -> completed.`);
  console.log(`Backfilled kind on ${resKind.modifiedCount} legacy claims.`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
