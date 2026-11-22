import mongoose from 'mongoose';

const { Schema } = mongoose;

const schema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: String,
    quantity: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true },
    // Which batches the damaged bottles were taken from (FIFO, available stock only) and their cost.
    allocations: [
      new Schema(
        { batch: { type: Schema.Types.ObjectId, ref: 'Batch' }, batchNumber: String, qty: Number, unitCost: Number, cost: Number },
        { _id: false },
      ),
    ],
    cost: { type: Number, required: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    recordedByName: String,
  },
  { timestamps: true },
);

export const DamageRecord = mongoose.model('DamageRecord', schema);
