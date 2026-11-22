import mongoose from 'mongoose';

const rate = (def) => ({ type: Number, default: def, min: 0 });

const schema = new mongoose.Schema(
  {
    _id: { type: String, default: 'main' },
    // Printing rates are NEVER hardcoded elsewhere: orders snapshot the rate they used.
    printingRates: {
      single: rate(50),
      double: rate(70),
      full: rate(105),
    },
    lowStockThreshold: { type: Number, default: 100, min: 0 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Setting = mongoose.model('Setting', schema);

export async function getSettings(session) {
  let s = await Setting.findById('main').session(session).lean();
  if (!s) {
    const [created] = await Setting.create([{ _id: 'main' }], { session });
    s = created.toObject();
  }
  return s;
}
