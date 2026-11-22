import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

schema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const BottleType = mongoose.model('BottleType', schema);
