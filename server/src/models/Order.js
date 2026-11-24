import mongoose from 'mongoose';

const { Schema } = mongoose;

export const PRINT_TYPES = ['single', 'double', 'full'];
export const PRINT_LABELS = { single: 'Single Side', double: 'Double Side', full: 'Full Bottle Wrap' };
export const ORDER_STATUSES = ['Confirmed', 'Reserved', 'Production', 'Completed', 'Delivered'];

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
