import mongoose from 'mongoose';

const { Schema } = mongoose;

const schema = new Schema({
  entityType: { type: String, enum: ['purchase', 'order', 'system'], required: true },
  entityId: { type: Schema.Types.ObjectId },
  entityRef: { type: String }, // human readable, e.g. PO-0001
  action: { type: String, required: true },
  message: { type: String, required: true },
  meta: { type: Schema.Types.Mixed },
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  userName: { type: String },
  at: { type: Date, default: Date.now },
});

schema.index({ entityType: 1, entityId: 1, at: 1 });
schema.index({ at: -1 });

export const Activity = mongoose.model('Activity', schema);
