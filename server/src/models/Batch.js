import mongoose from 'mongoose';

const { Schema } = mongoose;
const imm = (extra = {}) => ({ immutable: true, ...extra });

// One batch per purchase. Identity and the bottle cost are immutable.
// Final batch cost / unit cost = bottle cost + ALL expenses (including ones added later) / quantity.
// They only ever change when an expense is added, and every earlier value is kept in costHistory.
const costEntry = new Schema(
  {
    at: { type: Date, default: Date.now },
    reason: String,
    amount: Number, // expense amount that caused this change (0 for the first entry)
    expensesTotal: Number,
    finalCost: Number,
    unitCost: Number,
    by: String,
  },
  { _id: false },
);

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
    expensesTotal: { type: Number, required: true },
    finalCost: { type: Number, required: true },
    unitCost: { type: Number, required: true },
    costHistory: [costEntry], // append-only audit trail of every unit cost the batch has had

    // Stock counters (changed only inside transactions)
    acceptedQty: { type: Number, default: 0, min: 0 },
    reservedQty: { type: Number, default: 0, min: 0 },
    usedQty: { type: Number, default: 0, min: 0 },
    damagedQty: { type: Number, default: 0, min: 0 },
    firstReceivedAt: { type: Date },

    // Safe delete = archive: hidden from every list, search and total, kept in the database.
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String },
  },
  { timestamps: true },
);

schema.index({ purchaseDate: 1, seq: 1 });
schema.index({ bottleType: 1, purchaseDate: 1, seq: 1 });

export const Batch = mongoose.model('Batch', schema);
