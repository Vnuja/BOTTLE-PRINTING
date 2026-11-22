import mongoose from 'mongoose';

const { Schema } = mongoose;
const imm = (extra = {}) => ({ immutable: true, ...extra });

// One batch per purchase. The cost fields are IMMUTABLE: mongoose silently
// drops any attempt to update them, so batch costs can never be overwritten.
const schema = new Schema(
  {
    batchNumber: imm({ type: String, required: true, unique: true }),
    seq: imm({ type: Number, required: true }),
    purchase: imm({ type: Schema.Types.ObjectId, ref: 'Purchase', required: true, unique: true }),
    supplier: imm({ type: Schema.Types.ObjectId, ref: 'Supplier', required: true }),
    bottleType: imm({ type: Schema.Types.ObjectId, ref: 'BottleType', required: true }),
    purchaseDate: imm({ type: Date, required: true }),
    purchasedQty: imm({ type: Number, required: true, min: 1 }),

    bottleCost: imm({ type: Number, required: true }),
    expensesTotal: imm({ type: Number, required: true }),
    finalCost: imm({ type: Number, required: true }),
    unitCost: imm({ type: Number, required: true }),

    // Stock counters (changed only inside transactions)
    acceptedQty: { type: Number, default: 0, min: 0 },
    reservedQty: { type: Number, default: 0, min: 0 },
    usedQty: { type: Number, default: 0, min: 0 },
    damagedQty: { type: Number, default: 0, min: 0 },
    firstReceivedAt: { type: Date },
  },
  { timestamps: true },
);

schema.index({ purchaseDate: 1, seq: 1 });
schema.index({ bottleType: 1, purchaseDate: 1, seq: 1 });

export const Batch = mongoose.model('Batch', schema);
