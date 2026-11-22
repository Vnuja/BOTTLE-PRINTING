import mongoose from 'mongoose';

const { Schema } = mongoose;

export const EXPENSE_TYPES = [
  'delivery',
  'transport',
  'return_transport',
  'replacement_delivery',
  'other',
];
export const PURCHASE_STATUSES = ['Waiting', 'Partial', 'Completed'];
export const PAYMENT_STATUSES = ['Unpaid', 'Partially Paid', 'Paid'];

const expenseSchema = new Schema(
  {
    type: { type: String, enum: EXPENSE_TYPES, required: true },
    amount: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true },
    date: { type: Date, default: Date.now },
    // true when added after the batch was created (batch cost is frozen, so it is NOT in the batch cost)
    afterBatch: { type: Boolean, default: false },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const schema = new Schema(
  {
    purchaseNumber: { type: String, required: true, unique: true },
    purchaseDate: { type: Date, required: true },
    supplier: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true, index: true },
    bottleType: { type: Schema.Types.ObjectId, ref: 'BottleType', required: true },
    orderedQty: { type: Number, required: true, min: 1, immutable: true },
    unitPrice: { type: Number, required: true, min: 0, immutable: true },
    expectedDeliveryDate: { type: Date },
    notes: { type: String, trim: true },

    expenses: [expenseSchema],
    bottleCost: { type: Number, required: true },
    expensesTotal: { type: Number, default: 0 },
    totalPayable: { type: Number, required: true },
    batch: { type: Schema.Types.ObjectId, ref: 'Batch' },

    // Receiving counters (see core/purchaseState.js)
    receivedQty: { type: Number, default: 0 },
    rejectedQty: { type: Number, default: 0 },
    acceptedQty: { type: Number, default: 0 },
    replacementPending: { type: Number, default: 0 },
    waivedQty: { type: Number, default: 0 },
    receiptCount: { type: Number, default: 0 },
    status: { type: String, enum: PURCHASE_STATUSES, default: 'Waiting', index: true },
    completedAt: { type: Date },

    // Payment tracking
    paidTotal: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'Unpaid', index: true },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

schema.index({ purchaseDate: -1 });

export const Purchase = mongoose.model('Purchase', schema);
