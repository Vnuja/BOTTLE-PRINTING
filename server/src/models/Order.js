import mongoose from 'mongoose';

const { Schema } = mongoose;

export const PRINT_TYPES = ['single', 'double', 'full'];
export const PRINT_LABELS = { single: 'Single Side', double: 'Double Side', full: 'Full Bottle Wrap' };
export const ORDER_EXPENSE_TYPES = ['return_delivery', 'compensation', 'repair', 'other'];
export const ORDER_STATUSES = ['Confirmed', 'Reserved', 'Production', 'Completed', 'Delivered'];

const orderExpenseSchema = new Schema(
  {
    type: { type: String, enum: ORDER_EXPENSE_TYPES, required: true },
    amount: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true },
    date: { type: Date, default: Date.now },
    addedBy: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Payments made for the after-delivery expenses. Permanent records: never edited or deleted.
const expensePaymentSchema = new Schema(
  {
    type: { type: String, enum: ['advance', 'partial', 'full'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    paymentDate: { type: Date, required: true },
    method: { type: String, required: true, trim: true },
    reference: { type: String, trim: true },
    notes: { type: String, trim: true },
    recordedBy: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const allocationSchema = new Schema(
  {
    batch: { type: Schema.Types.ObjectId, ref: 'Batch' },
    batchNumber: String,
    qty: Number,
    unitCost: Number,
    cost: Number,
  },
  { _id: false },
);

const profitSchema = new Schema(
  {
    revenue: Number,
    bottleCost: Number,
    printingCost: Number,
    damageCost: Number,
    deliveryCost: Number,
    expensesTotal: Number,
    grossProfit: Number,
    profitPct: Number,
  },
  { _id: false },
);

const schema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    orderDate: { type: Date, required: true },

    // Business rule: customer quantity, price and printing cost never change after confirmation.
    quantity: { type: Number, required: true, min: 1, immutable: true },
    sellingPrice: { type: Number, required: true, min: 0, immutable: true },
    printType: { type: String, enum: PRINT_TYPES, required: true, immutable: true },
    printingRate: { type: Number, required: true, immutable: true },
    printingCost: { type: Number, required: true, immutable: true },
    revenue: { type: Number, required: true, immutable: true },

    bottleType: { type: Schema.Types.ObjectId, ref: 'BottleType' },
    status: { type: String, enum: ORDER_STATUSES, default: 'Confirmed', index: true },
    notes: { type: String, trim: true },

    // Integration hooks for the future quotation system (Version 1 = 'manual').
    source: { type: String, default: 'manual' },
    externalRef: { type: String, trim: true },

    allocations: [allocationSchema],
    bottleCost: { type: Number, default: 0 },
    damageQty: { type: Number, default: 0 },
    damageCost: { type: Number, default: 0 },
    deliveryCost: { type: Number, default: 0 }, // entered when the order is marked Delivered
    expenses: [orderExpenseSchema], // extra costs added after delivery; they reduce the delivered profit
    expensesTotal: { type: Number, default: 0 },
    expensePayments: [expensePaymentSchema],
    expensePaidTotal: { type: Number, default: 0 },
    profit: { type: profitSchema, default: undefined },

    reservedAt: Date,
    productionStartedAt: Date,
    completedAt: Date,
    deliveredAt: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },

    // Safe delete = archive: hidden from every list, search and total, kept in the database.
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String },
  },
  { timestamps: true },
);

schema.index(
  { source: 1, externalRef: 1 },
  { unique: true, partialFilterExpression: { externalRef: { $type: 'string' } } },
);
schema.index({ orderDate: -1 });

export const Order = mongoose.model('Order', schema);
