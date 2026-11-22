import mongoose from 'mongoose';

const { Schema } = mongoose;

const schema = new Schema(
  {
    purchase: { type: Schema.Types.ObjectId, ref: 'Purchase', required: true, index: true },
    type: { type: String, enum: ['advance', 'partial', 'full'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentDate: { type: Date, required: true },
    method: { type: String, required: true, trim: true },
    reference: { type: String, trim: true },
    notes: { type: String, trim: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Payment = mongoose.model('Payment', schema);
