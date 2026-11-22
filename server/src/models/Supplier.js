import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true },
    address: { type: String, trim: true },
    notes: { type: String, trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

schema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const Supplier = mongoose.model('Supplier', schema);
