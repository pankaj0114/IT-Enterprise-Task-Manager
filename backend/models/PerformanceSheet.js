import mongoose from 'mongoose';

const { Schema } = mongoose;

const columnSchema = new Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['text', 'number', 'date', 'checkbox'],
      default: 'text',
    },
    editableByEmployee: { type: Boolean, default: false },
    isPerformanceMetric: { type: Boolean, default: false },
  },
  { _id: false },
);

const cellSchema = new Schema(
  {
    columnKey: { type: String, required: true },
    value: { type: Schema.Types.Mixed, default: '' },
  },
  { _id: false },
);

const rowSchema = new Schema(
  {
    rowId: { type: String, required: true },
    cells: { type: [cellSchema], default: [] },
  },
  { _id: false },
);

const historySchema = new Schema(
  {
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedByRole: { type: String, default: '' },
    action: {
      type: String,
      enum: ['cell_updated', 'sheet_structure_updated'],
      default: 'cell_updated',
    },
    rowId: { type: String, default: null },
    columnKey: { type: String, default: null },
    oldValue: { type: Schema.Types.Mixed, default: null },
    newValue: { type: Schema.Types.Mixed, default: null },
    description: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const performanceSheetSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    employee: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    periodType: {
      type: String,
      enum: ['monthly', 'weekly'],
      default: 'monthly',
    },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    columns: { type: [columnSchema], default: [] },
    rows: { type: [rowSchema], default: [] },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

performanceSheetSchema.index({ employee: 1, periodStart: 1, periodEnd: 1 });
performanceSheetSchema.index({ createdBy: 1, createdAt: -1 });

const PerformanceSheet = mongoose.model(
  'PerformanceSheet',
  performanceSheetSchema,
);
export default PerformanceSheet;
