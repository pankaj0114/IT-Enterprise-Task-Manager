import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import PerformanceSheet from '../models/PerformanceSheet.js';
import User from '../models/User.js';

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const getUserId = (req) => req.user?.id || req.user?._id;
const isAdmin = (req) => ['admin', 'super_admin'].includes(req.user?.role);

const normalizeColumns = (columns = []) => {
  if (!Array.isArray(columns) || columns.length > 60) {
    throw new Error('Columns must be an array with no more than 60 items.');
  }
  const seen = new Set();
  return columns.map((column) => {
    const key = String(column.key || '').trim();
    const label = String(column.label || '').trim();
    if (!key || !label || key.length > 80 || label.length > 100) {
      throw new Error('Every column must have a valid key and label.');
    }
    if (seen.has(key)) throw new Error(`Duplicate column key: ${key}`);
    seen.add(key);
    const type = ['text', 'number', 'date', 'checkbox'].includes(column.type)
      ? column.type
      : 'text';
    return {
      key,
      label,
      type,
      editableByEmployee: Boolean(column.editableByEmployee),
      isPerformanceMetric: Boolean(column.isPerformanceMetric),
    };
  });
};

const normalizeRows = (rows = [], columns = []) => {
  if (!Array.isArray(rows) || rows.length > 500) {
    throw new Error('Rows must be an array with no more than 500 items.');
  }
  const allowedKeys = new Set(columns.map((column) => column.key));
  const rowIds = new Set();
  return rows.map((row) => {
    const rowId = String(row.rowId || '').trim();
    if (!rowId || rowId.length > 100 || rowIds.has(rowId)) {
      throw new Error('Every row must have a unique rowId.');
    }
    rowIds.add(rowId);
    const cells = Array.isArray(row.cells) ? row.cells : [];
    const cellKeys = new Set();
    const normalizedCells = cells.map((cell) => {
      const columnKey = String(cell.columnKey || '');
      if (!allowedKeys.has(columnKey) || cellKeys.has(columnKey)) {
        throw new Error(`Invalid or duplicate cell column: ${columnKey}`);
      }
      cellKeys.add(columnKey);
      return { columnKey, value: cell.value ?? '' };
    });
    return { rowId, cells: normalizedCells };
  });
};

const canAccessSheet = (sheet, req) => {
  const assignedEmployeeId = sheet.employee?._id || sheet.employee;
  return isAdmin(req) || String(assignedEmployeeId) === String(getUserId(req));
};

// POST /api/performance-sheets — Admin creates an employee sheet.
export const createPerformanceSheet = async (req, res) => {
  try {
    const {
      title,
      employeeId,
      periodType = 'monthly',
      periodStart,
      periodEnd,
      columns = [],
      rows = [],
    } = req.body;

    if (!title?.trim() || !employeeId || !periodStart || !periodEnd) {
      return res.status(400).json({
        success: false,
        message: 'Title, employee, period start and period end are required.',
      });
    }
    if (!isValidId(employeeId)) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid employee ID.' });
    }
    if (!['monthly', 'weekly'].includes(periodType)) {
      return res.status(400).json({
        success: false,
        message: 'periodType must be monthly or weekly.',
      });
    }
    const start = new Date(periodStart);
    const end = new Date(periodEnd);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      start >= end
    ) {
      return res
        .status(400)
        .json({ success: false, message: 'Please provide a valid period.' });
    }

    const employee = await User.findOne({
      _id: employeeId,
      role: 'employee',
      isActive: true,
    }).select('_id name email role');
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: 'Active employee not found.' });
    }

    const normalizedColumns = normalizeColumns(columns);
    const normalizedRows = normalizeRows(rows, normalizedColumns);
    const duplicate = await PerformanceSheet.findOne({
      employee: employeeId,
      periodType,
      periodStart: start,
      periodEnd: end,
    }).select('_id');
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: 'A sheet already exists for this employee and period.',
      });
    }

    const sheet = await PerformanceSheet.create({
      title: title.trim(),
      employee: employeeId,
      createdBy: getUserId(req),
      periodType,
      periodStart: start,
      periodEnd: end,
      columns: normalizedColumns,
      rows: normalizedRows,
    });

    return res
      .status(201)
      .json({ success: true, message: 'Performance sheet created.', sheet });
  } catch (error) {
    console.error('createPerformanceSheet:', error);
    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to create performance sheet.',
    });
  }
};

// GET /api/performance-sheets/admin — Admin lists all sheets.
export const getAdminPerformanceSheets = async (req, res) => {
  try {
    const { employeeId, periodType } = req.query;
    const filter = {};
    if (employeeId) {
      if (!isValidId(employeeId))
        return res
          .status(400)
          .json({ success: false, message: 'Invalid employee ID.' });
      filter.employee = employeeId;
    }
    if (periodType && ['monthly', 'weekly'].includes(periodType))
      filter.periodType = periodType;

    const sheets = await PerformanceSheet.find(filter)
      .populate('employee', 'name email role')
      .populate('createdBy', 'name email')
      .sort({ periodStart: -1, updatedAt: -1 });
    return res.json({ success: true, count: sheets.length, sheets });
  } catch (error) {
    console.error('getAdminPerformanceSheets:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Unable to fetch performance sheets.' });
  }
};

// GET /api/performance-sheets/my — Employee gets their latest sheet, or filters by period.
export const getMyPerformanceSheet = async (req, res) => {
  try {
    const filter = { employee: getUserId(req) };
    if (
      req.query.periodType &&
      ['monthly', 'weekly'].includes(req.query.periodType)
    ) {
      filter.periodType = req.query.periodType;
    }
    if (req.query.sheetId) {
      if (!isValidId(req.query.sheetId))
        return res
          .status(400)
          .json({ success: false, message: 'Invalid sheet ID.' });
      filter._id = req.query.sheetId;
    }
    const sheet = await PerformanceSheet.findOne(filter).sort({
      periodStart: -1,
      updatedAt: -1,
    });
    if (!sheet)
      return res.status(404).json({
        success: false,
        message: 'No performance sheet has been assigned to you yet.',
      });
    return res.json({ success: true, sheet });
  } catch (error) {
    console.error('getMyPerformanceSheet:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to fetch your performance sheet.',
    });
  }
};

// GET /api/performance-sheets/:id — Admin or assigned employee gets one sheet.
export const getPerformanceSheetById = async (req, res) => {
  try {
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid sheet ID.' });
    const sheet = await PerformanceSheet.findById(req.params.id)
      .populate('employee', 'name email role')
      .populate('createdBy', 'name email');
    if (!sheet)
      return res
        .status(404)
        .json({ success: false, message: 'Performance sheet not found.' });
    if (!canAccessSheet(sheet, req))
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to access this sheet.',
      });
    return res.json({ success: true, sheet });
  } catch (error) {
    console.error('getPerformanceSheetById:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Unable to fetch performance sheet.' });
  }
};

// PATCH /api/performance-sheets/:id — Admin changes sheet structure, rows and permissions.
export const updatePerformanceSheet = async (req, res) => {
  try {
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid sheet ID.' });
    const sheet = await PerformanceSheet.findById(req.params.id);
    if (!sheet)
      return res
        .status(404)
        .json({ success: false, message: 'Performance sheet not found.' });

    const allowed = [
      'title',
      'periodType',
      'periodStart',
      'periodEnd',
      'columns',
      'rows',
    ];
    const unexpected = Object.keys(req.body).filter(
      (key) => !allowed.includes(key),
    );
    if (unexpected.length)
      return res.status(400).json({
        success: false,
        message: `Unsupported fields: ${unexpected.join(', ')}`,
      });

    if (req.body.title !== undefined) {
      if (!String(req.body.title).trim())
        return res
          .status(400)
          .json({ success: false, message: 'Title cannot be empty.' });
      sheet.title = String(req.body.title).trim();
    }
    if (req.body.periodType !== undefined) {
      if (!['monthly', 'weekly'].includes(req.body.periodType))
        return res
          .status(400)
          .json({ success: false, message: 'Invalid period type.' });
      sheet.periodType = req.body.periodType;
    }
    if (req.body.periodStart !== undefined)
      sheet.periodStart = new Date(req.body.periodStart);
    if (req.body.periodEnd !== undefined)
      sheet.periodEnd = new Date(req.body.periodEnd);
    if (
      Number.isNaN(sheet.periodStart.getTime()) ||
      Number.isNaN(sheet.periodEnd.getTime()) ||
      sheet.periodStart >= sheet.periodEnd
    ) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid sheet period.' });
    }
    if (req.body.columns !== undefined)
      sheet.columns = normalizeColumns(req.body.columns);
    if (req.body.rows !== undefined)
      sheet.rows = normalizeRows(req.body.rows, sheet.columns);
    else if (req.body.columns !== undefined) {
      const validKeys = new Set(sheet.columns.map((column) => column.key));
      sheet.rows.forEach((row) => {
        row.cells = row.cells.filter((cell) => validKeys.has(cell.columnKey));
      });
    }

    sheet.history.push({
      updatedBy: getUserId(req),
      updatedByRole: req.user.role,
      action: 'sheet_structure_updated',
      description:
        'Admin updated sheet structure, rows, columns, or permissions.',
    });
    if (sheet.history.length > 1000)
      sheet.history.splice(0, sheet.history.length - 1000);
    await sheet.save();
    return res.json({
      success: true,
      message: 'Performance sheet updated.',
      sheet,
    });
  } catch (error) {
    console.error('updatePerformanceSheet:', error);
    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to update performance sheet.',
    });
  }
};

// PATCH /api/performance-sheets/:id/cells — Assigned employee updates one permitted cell.
export const updatePerformanceCell = async (req, res) => {
  try {
    const { rowId, columnKey, value } = req.body;
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid sheet ID.' });
    if (!rowId || !columnKey || value === undefined)
      return res.status(400).json({
        success: false,
        message: 'rowId, columnKey and value are required.',
      });

    const sheet = await PerformanceSheet.findById(req.params.id);
    if (!sheet)
      return res
        .status(404)
        .json({ success: false, message: 'Performance sheet not found.' });
    if (String(sheet.employee) !== String(getUserId(req))) {
      return res.status(403).json({
        success: false,
        message: 'You can only edit your own assigned sheet.',
      });
    }

    const column = sheet.columns.find((item) => item.key === columnKey);
    if (!column)
      return res
        .status(404)
        .json({ success: false, message: 'Column not found.' });
    if (!column.editableByEmployee)
      return res
        .status(403)
        .json({ success: false, message: 'Admin has locked this column.' });

    const row = sheet.rows.find((item) => item.rowId === String(rowId));
    if (!row)
      return res
        .status(404)
        .json({ success: false, message: 'Row not found.' });

    let safeValue = value;
    if (
      column.type === 'number' &&
      value !== '' &&
      !Number.isFinite(Number(value))
    ) {
      return res
        .status(400)
        .json({ success: false, message: 'This cell only accepts a number.' });
    }
    if (column.type === 'number' && value !== '') safeValue = Number(value);
    if (
      column.type === 'text' &&
      typeof value !== 'string' &&
      typeof value !== 'number'
    ) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid cell value.' });
    }
    if (column.type === 'text' && String(value).length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Cell text cannot exceed 5000 characters.',
      });
    }
    if (column.type === 'checkbox') {
      if (typeof value !== 'boolean') {
        return res.status(400).json({
          success: false,
          message: 'This cell only accepts true or false.',
        });
      }

      safeValue = value;
    }
    if (
      column.type === 'date' &&
      value !== '' &&
      Number.isNaN(new Date(value).getTime())
    ) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid date value.' });
    }

    let cell = row.cells.find((item) => item.columnKey === columnKey);
    const oldValue = cell ? cell.value : '';
    if (!cell) {
      row.cells.push({ columnKey, value: safeValue });
    } else {
      cell.value = safeValue;
    }

    sheet.history.push({
      updatedBy: getUserId(req),
      updatedByRole: req.user.role,
      action: 'cell_updated',
      rowId: String(rowId),
      columnKey,
      oldValue,
      newValue: safeValue,
      description: `${column.label} updated`,
    });
    if (sheet.history.length > 1000)
      sheet.history.splice(0, sheet.history.length - 1000);
    await sheet.save();

    return res.json({
      success: true,
      message: 'Cell saved.',
      rowId,
      columnKey,
      value: safeValue,
      updatedAt: sheet.updatedAt,
    });
  } catch (error) {
    console.error('updatePerformanceCell:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Unable to save cell.' });
  }
};

// GET /api/performance-sheets/:id/history — Admin or assigned employee.
export const getPerformanceHistory = async (req, res) => {
  try {
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid sheet ID.' });
    const sheet = await PerformanceSheet.findById(req.params.id).populate(
      'history.updatedBy',
      'name email role',
    );
    if (!sheet)
      return res
        .status(404)
        .json({ success: false, message: 'Performance sheet not found.' });
    if (!canAccessSheet(sheet, req))
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to view this history.',
      });
    const history = [...sheet.history].sort(
      (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
    );
    return res.json({ success: true, count: history.length, history });
  } catch (error) {
    console.error('getPerformanceHistory:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to fetch performance history.',
    });
  }
};

// GET /api/performance-sheets/:id/export — Admin or assigned employee downloads Excel.
export const exportPerformanceSheet = async (req, res) => {
  try {
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid sheet ID.' });
    const sheet = await PerformanceSheet.findById(req.params.id).populate(
      'employee',
      'name email',
    );
    if (!sheet)
      return res
        .status(404)
        .json({ success: false, message: 'Performance sheet not found.' });
    if (!canAccessSheet(sheet, req))
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to export this sheet.',
      });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Task Management System';
    workbook.created = new Date();
    const worksheet = workbook.addWorksheet('Performance');
    worksheet.addRow(['Employee', sheet.employee?.name || '']);
    worksheet.addRow(['Email', sheet.employee?.email || '']);
    worksheet.addRow(['Sheet', sheet.title]);
    worksheet.addRow(['Period Type', sheet.periodType]);
    worksheet.addRow(['Period Start', sheet.periodStart]);
    worksheet.addRow(['Period End', sheet.periodEnd]);
    worksheet.addRow([]);

    const headers = sheet.columns.map((column) => column.label);
    worksheet.addRow(headers);
    const headerRow = worksheet.lastRow;
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1D4ED8' },
    };

    for (const row of sheet.rows) {
      const values = sheet.columns.map((column) => {
        const cell = row.cells.find((item) => item.columnKey === column.key);
        return cell?.value ?? '';
      });
      worksheet.addRow(values);
    }
    worksheet.columns.forEach((column) => {
      column.width = 22;
    });
    worksheet.views = [{ state: 'frozen', ySplit: 8 }];

    const safeName = `${(sheet.employee?.name || 'Employee').replace(/[^a-z0-9-_]/gi, '-')}-${sheet.periodStart.toISOString().slice(0, 7)}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    console.error('exportPerformanceSheet:', error);
    if (!res.headersSent)
      return res
        .status(500)
        .json({ success: false, message: 'Unable to export Excel file.' });
  }
};
