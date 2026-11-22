import mongoose from 'mongoose';

const { Schema } = mongoose;

// Immutable log of every goods receipt (one purchase may have many).
const schema = new Schema(
  {
    purchase: { type: Schema.Types.ObjectId, ref: 'Purchase', required: true, index: true },
    kind: { type: String, enum: ['normal', 'replacement'], default: 'normal' },
    receivedQty: { type: Number, required: true, min: 1 },
    rejectedQty: { type: Number, default: 0, min: 0 },
    acceptedQty: { type: Number, required: true, min: 0 },
    replacementExpected: { type: Boolean, default: true },
    receivedDate: { type: Date, required: true },
    notes: { type: String, trim: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Receipt = mongoose.model('Receipt', schema);
