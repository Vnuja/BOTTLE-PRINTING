import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: { type: String },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model('Counter', schema);
