import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  CalendarDays,
  Download,
  FileSpreadsheet,
  History,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';

const API_BASE = 'http://localhost:5000/api';

const makeId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `row_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

const authConfig = (extra = {}) => ({
  ...extra,
  headers: {
    Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
    ...(extra.headers || {}),
  },
});

const getCellValue = (row, columnKey) =>
  row?.cells?.find((cell) => cell.columnKey === columnKey)?.value ?? '';

const setCellValue = (row, columnKey, value) => {
  const cells = [...(row.cells || [])];
  const index = cells.findIndex((cell) => cell.columnKey === columnKey);
  if (index >= 0) cells[index] = { ...cells[index], value };
  else cells.push({ columnKey, value });
  return { ...row, cells };
};

const toDateInput = (date) => {
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const formatDate = (date) =>
  date
    ? new Date(date).toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

const defaultColumns = () => [
  {
    key: 'activity',
    label: 'Activity',
    type: 'text',
    editableByEmployee: false,
    isPerformanceMetric: false,
  },
  {
    key: 'target',
    label: 'Target',
    type: 'number',
    editableByEmployee: false,
    isPerformanceMetric: true,
  },
  {
    key: 'actual',
    label: 'Actual',
    type: 'number',
    editableByEmployee: true,
    isPerformanceMetric: true,
  },
  {
    key: 'remarks',
    label: 'Remarks',
    type: 'text',
    editableByEmployee: true,
    isPerformanceMetric: false,
  },
];

const defaultRows = () => [
  {
    rowId: makeId(),
    cells: [
      { columnKey: 'activity', value: 'New activity' },
      { columnKey: 'target', value: 0 },
      { columnKey: 'actual', value: 0 },
      { columnKey: 'remarks', value: '' },
    ],
  },
];

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
const buttonPrimary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
const buttonSecondary =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';

export default function AdminMonthlySheet() {
  const [employees, setEmployees] = useState([]);
  const [sheets, setSheets] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [sheet, setSheet] = useState(null);
  const [title, setTitle] = useState('Monthly Performance Sheet');
  const [periodType, setPeriodType] = useState('monthly');
  const [periodStart, setPeriodStart] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [periodEnd, setPeriodEnd] = useState(() => {
    const now = new Date();
    return toDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  });
  const [columns, setColumns] = useState(defaultColumns);
  const [rows, setRows] = useState(defaultRows);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedEmployee = useMemo(
    () => employees.find((employee) => employee._id === selectedEmployeeId),
    [employees, selectedEmployeeId],
  );

  const filteredSheets = useMemo(
    () =>
      selectedEmployeeId
        ? sheets.filter((item) => {
            const employeeId = item.employee?._id || item.employee;
            return String(employeeId) === String(selectedEmployeeId);
          })
        : sheets,
    [sheets, selectedEmployeeId],
  );

  const metricSummary = useMemo(() => {
    const targetColumn = columns.find(
      (column) =>
        ['target', 'goal'].includes(column.key.toLowerCase()) ||
        column.label.toLowerCase().includes('target'),
    );
    const actualColumn = columns.find(
      (column) =>
        ['actual', 'completed'].includes(column.key.toLowerCase()) ||
        column.label.toLowerCase().includes('actual'),
    );
    if (!targetColumn || !actualColumn)
      return { target: 0, actual: 0, progress: 0, available: false };

    const totals = rows.reduce(
      (sum, row) => ({
        target: sum.target + (Number(getCellValue(row, targetColumn.key)) || 0),
        actual: sum.actual + (Number(getCellValue(row, actualColumn.key)) || 0),
      }),
      { target: 0, actual: 0 },
    );
    return {
      ...totals,
      progress:
        totals.target > 0
          ? Math.round((totals.actual / totals.target) * 100)
          : 0,
      available: true,
    };
  }, [columns, rows]);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [employeeResponse, sheetResponse] = await Promise.all([
        axios.get(`${API_BASE}/admin/employees`, authConfig()),
        axios.get(`${API_BASE}/performance-sheets/admin`, authConfig()),
      ]);

      const employeeList = Array.isArray(employeeResponse.data)
        ? employeeResponse.data
        : employeeResponse.data?.employees || [];
      // The existing employee endpoint returns employees and HR managers.
      // The backend should return role so this screen can select employees only.
      setEmployees(
        employeeList.filter(
          (person) => !person.role || person.role === 'employee',
        ),
      );

      const sheetList = sheetResponse.data?.sheets || [];
      setSheets(sheetList);
    } catch (requestError) {
      console.error('Monthly Sheet initial load failed:', requestError);
      setError(
        requestError.response?.data?.message ||
          'Unable to load employees or monthly sheets. Check that the Step 1 backend routes are registered.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const resetEditor = () => {
    setSelectedSheetId('');
    setSheet(null);
    setTitle('Monthly Performance Sheet');
    setPeriodType('monthly');
    setColumns(defaultColumns());
    setRows(defaultRows());
    setHistory([]);
    setNotice('');
  };

  const chooseSheet = async (sheetId) => {
    if (!sheetId) {
      resetEditor();
      return;
    }
    setError('');
    setNotice('');
    try {
      const response = await axios.get(
        `${API_BASE}/performance-sheets/${sheetId}`,
        authConfig(),
      );
      const loaded = response.data?.sheet;
      if (!loaded) throw new Error('The sheet response was empty.');
      setSheet(loaded);
      setSelectedSheetId(loaded._id);
      setSelectedEmployeeId(loaded.employee?._id || loaded.employee);
      setTitle(loaded.title || 'Monthly Performance Sheet');
      setPeriodType(loaded.periodType || 'monthly');
      setPeriodStart(toDateInput(loaded.periodStart));
      setPeriodEnd(toDateInput(loaded.periodEnd));
      setColumns((loaded.columns || []).map((column) => ({ ...column })));
      setRows(
        (loaded.rows || []).map((row) => ({
          ...row,
          cells: (row.cells || []).map((cell) => ({ ...cell })),
        })),
      );
      await loadHistory(loaded._id);
    } catch (requestError) {
      console.error('Unable to open performance sheet:', requestError);
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Unable to open this sheet.',
      );
    }
  };

  const loadHistory = async (sheetId) => {
    if (!sheetId) return;
    setLoadingHistory(true);
    try {
      const response = await axios.get(
        `${API_BASE}/performance-sheets/${sheetId}/history`,
        authConfig(),
      );
      setHistory(response.data?.history || []);
    } catch (requestError) {
      console.error('Unable to load sheet history:', requestError);
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const addColumn = () => {
    const label = window.prompt('Enter the new column name:');
    if (!label?.trim()) return;
    const keyBase =
      label
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'column';
    let key = keyBase;
    let suffix = 2;
    while (columns.some((column) => column.key === key))
      key = `${keyBase}_${suffix++}`;
    setColumns((current) => [
      ...current,
      {
        key,
        label: label.trim(),
        type: 'text',
        editableByEmployee: false,
        isPerformanceMetric: false,
      },
    ]);
    setRows((current) => current.map((row) => setCellValue(row, key, '')));
  };

  const renameColumn = (column) => {
    const label = window.prompt('Rename column:', column.label);
    if (!label?.trim()) return;
    setColumns((current) =>
      current.map((item) =>
        item.key === column.key ? { ...item, label: label.trim() } : item,
      ),
    );
  };

  const removeColumn = (columnKey) => {
    const column = columns.find((item) => item.key === columnKey);
    if (
      !window.confirm(
        `Remove the "${column?.label || columnKey}" column and its cell values?`,
      )
    )
      return;
    setColumns((current) => current.filter((item) => item.key !== columnKey));
    setRows((current) =>
      current.map((row) => ({
        ...row,
        cells: (row.cells || []).filter((cell) => cell.columnKey !== columnKey),
      })),
    );
  };

  const addRow = () => {
    setRows((current) => [
      ...current,
      {
        rowId: makeId(),
        cells: columns.map((column) => ({ columnKey: column.key, value: '' })),
      },
    ]);
  };

  const removeRow = (rowId) => {
    setRows((current) => current.filter((row) => row.rowId !== rowId));
  };

  const updateCell = (rowId, columnKey, value) => {
    const column = columns.find((item) => item.key === columnKey);

    let nextValue = value;

    if (column?.type === 'number' && value !== '') {
      nextValue = Number(value);
    }

    if (column?.type === 'checkbox') {
      nextValue = Boolean(value);
    }

    setRows((current) =>
      current.map((row) =>
        row.rowId === rowId ? setCellValue(row, columnKey, nextValue) : row,
      ),
    );
  };
  const updateColumn = (columnKey, changes) => {
    setColumns((current) =>
      current.map((column) =>
        column.key === columnKey ? { ...column, ...changes } : column,
      ),
    );

    if (changes.type === 'checkbox') {
      setRows((current) =>
        current.map((row) => {
          const existingValue = getCellValue(row, columnKey);

          const booleanValue =
            existingValue === true ||
            existingValue === 'true' ||
            existingValue === 1;

          return setCellValue(row, columnKey, booleanValue);
        }),
      );
    }
  };

  const createSheet = async () => {
    if (!selectedEmployeeId) {
      setError('Please select an employee first.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a sheet title.');
      return;
    }
    if (
      !periodStart ||
      !periodEnd ||
      new Date(periodStart) >= new Date(periodEnd)
    ) {
      setError('Please select a valid start date and end date.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await axios.post(
        `${API_BASE}/performance-sheets`,
        {
          title: title.trim(),
          employeeId: selectedEmployeeId,
          periodType,
          periodStart: new Date(`${periodStart}T00:00:00`).toISOString(),
          periodEnd: new Date(`${periodEnd}T23:59:59`).toISOString(),
          columns,
          rows,
        },
        authConfig(),
      );
      const created = response.data?.sheet;
      if (!created?._id)
        throw new Error('The server did not return the created sheet.');
      setNotice('Monthly Sheet created successfully.');
      await loadInitialData();
      await chooseSheet(created._id);
    } catch (requestError) {
      console.error('Create Monthly Sheet failed:', requestError);
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Unable to create the sheet.',
      );
    } finally {
      setSaving(false);
    }
  };

  const saveSheet = async () => {
    if (!selectedSheetId) return createSheet();
    if (!title.trim()) {
      setError('Please enter a sheet title.');
      return;
    }
    if (
      !periodStart ||
      !periodEnd ||
      new Date(periodStart) >= new Date(periodEnd)
    ) {
      setError('Please select a valid start date and end date.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await axios.patch(
        `${API_BASE}/performance-sheets/${selectedSheetId}`,
        {
          title: title.trim(),
          periodType,
          periodStart: new Date(`${periodStart}T00:00:00`).toISOString(),
          periodEnd: new Date(`${periodEnd}T23:59:59`).toISOString(),
          columns,
          rows,
        },
        authConfig(),
      );
      const updated = response.data?.sheet;
      if (updated) setSheet(updated);
      setNotice('Sheet structure and changes saved successfully.');
      await loadInitialData();
      await loadHistory(selectedSheetId);
    } catch (requestError) {
      console.error('Save Monthly Sheet failed:', requestError);
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          'Unable to save the sheet.',
      );
    } finally {
      setSaving(false);
    }
  };

  const exportSheet = async () => {
    if (!selectedSheetId) {
      setError('Create or open a sheet before exporting.');
      return;
    }
    try {
      const response = await axios.get(
        `${API_BASE}/performance-sheets/${selectedSheetId}/export`,
        { ...authConfig(), responseType: 'blob' },
      );
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(selectedEmployee?.name || 'Employee').replace(/[^a-z0-9-_]/gi, '-')}-Monthly-Sheet.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (requestError) {
      console.error('Excel export failed:', requestError);
      setError('Unable to export Excel. Please save the sheet and try again.');
    }
  };

  const openHistory = () => {
    if (selectedSheetId) loadHistory(selectedSheetId);
  };

  return (
    <div className="mx-auto w-full max-w-375 space-y-6 px-1 sm:px-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-7 w-7 text-blue-600" />
            <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">
              Monthly Sheet
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Create employee performance sheets, manage permissions and track
            progress.
          </p>
        </div>
        <button
          type="button"
          onClick={loadInitialData}
          className={buttonSecondary}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />{' '}
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
          >
            <X size={17} />
          </button>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss message"
          >
            <X size={17} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-slate-800">
            <Users className="h-5 w-5 text-blue-600" />
            <h2 className="font-semibold">Employee & Sheets</h2>
          </div>
          <div>
            <label
              htmlFor="monthly-sheet-employee"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Select employee
            </label>
            <select
              id="monthly-sheet-employee"
              className={inputClass}
              value={selectedEmployeeId}
              onChange={(event) => {
                setSelectedEmployeeId(event.target.value);
                resetEditor();
              }}
            >
              <option value="">Choose an employee</option>
              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.name || employee.email}{' '}
                  {employee.email ? `(${employee.email})` : ''}
                </option>
              ))}
            </select>
            {!loading && employees.length === 0 && (
              <p className="mt-2 text-xs text-amber-700">
                No employees found. Check the employee API response and role
                filter.
              </p>
            )}
          </div>

          <button
            type="button"
            className={`${buttonPrimary} w-full`}
            disabled={!selectedEmployeeId}
            onClick={() => {
              resetEditor();
              setSelectedEmployeeId((current) => current);
            }}
          >
            <Plus size={17} /> Create new sheet
          </button>

          <div className="border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700">
                Existing sheets
              </h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                {filteredSheets.length}
              </span>
            </div>
            {!selectedEmployeeId ? (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                Select an employee to see their sheets.
              </p>
            ) : filteredSheets.length === 0 ? (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                No sheets created for this employee yet.
              </p>
            ) : (
              <div className="max-h-105 space-y-2 overflow-y-auto pr-1">
                {filteredSheets.map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => chooseSheet(item._id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${selectedSheetId === item._id ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-100' : 'border-slate-200 hover:border-blue-200 hover:bg-slate-50'}`}
                  >
                    <span className="block truncate text-sm font-semibold text-slate-800">
                      {item.title}
                    </span>
                    <span className="mt-1 block text-xs capitalize text-slate-500">
                      {item.periodType} · {formatDate(item.periodStart)} –{' '}
                      {formatDate(item.periodEnd)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        <main className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">
                  {selectedSheetId
                    ? 'Edit performance sheet'
                    : 'Create performance sheet'}
                </h2>
                <p className="text-sm text-slate-500">
                  {selectedEmployee
                    ? `Assigned to ${selectedEmployee.name || selectedEmployee.email}`
                    : 'Select an employee to get started.'}
                </p>
              </div>
              {selectedSheetId && (
                <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                  Existing sheet
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="md:col-span-2 xl:col-span-2">
                <label
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                  htmlFor="sheet-title"
                >
                  Sheet title
                </label>
                <input
                  id="sheet-title"
                  className={inputClass}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="e.g. December Performance"
                />
              </div>
              <div>
                <label
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                  htmlFor="sheet-period-type"
                >
                  Period type
                </label>
                <select
                  id="sheet-period-type"
                  className={inputClass}
                  value={periodType}
                  onChange={(event) => setPeriodType(event.target.value)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
              <div className="flex items-end">
                <div className="w-full rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  <CalendarDays size={15} className="mb-1 text-blue-600" />
                  {periodType === 'monthly'
                    ? 'Monthly target period'
                    : 'Weekly target period'}
                </div>
              </div>
              <div>
                <label
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                  htmlFor="sheet-start"
                >
                  Start date
                </label>
                <input
                  id="sheet-start"
                  type="date"
                  className={inputClass}
                  value={periodStart}
                  onChange={(event) => setPeriodStart(event.target.value)}
                />
              </div>
              <div>
                <label
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                  htmlFor="sheet-end"
                >
                  End date
                </label>
                <input
                  id="sheet-end"
                  type="date"
                  className={inputClass}
                  value={periodEnd}
                  onChange={(event) => setPeriodEnd(event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">
                  Sheet editor
                </h2>
                <p className="text-sm text-slate-500">
                  Rename columns, add rows and choose which columns employees
                  can edit.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={addColumn}
                  className={buttonSecondary}
                >
                  <Plus size={15} /> Add column
                </button>
                <button
                  type="button"
                  onClick={addRow}
                  className={buttonSecondary}
                >
                  <Plus size={15} /> Add row
                </button>
              </div>
            </div>

            {columns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                No columns yet. Select Add column to start building this sheet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-225 w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="w-12 border-b border-slate-200 px-3 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        #
                      </th>
                      {columns.map((column) => (
                        <th
                          key={column.key}
                          className="min-w-44 border-b border-slate-200 px-3 py-3 align-top"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => renameColumn(column)}
                                className="max-w-40 truncate text-left font-semibold text-slate-800 hover:text-blue-700"
                                title="Click to rename"
                              >
                                {column.label}
                              </button>
                              <select
                                aria-label={`Data type for ${column.label}`}
                                className="mt-1 block max-w-28 rounded border border-slate-200 bg-white px-1.5 py-1 text-xs font-normal text-slate-500"
                                value={column.type || 'text'}
                                onChange={(event) =>
                                  updateColumn(column.key, {
                                    type: event.target.value,
                                  })
                                }
                              >
                                <option value="text">Text</option>
                                <option value="number">Number</option>
                                <option value="date">Date</option>
                                <option value="checkbox">Checkbox</option>
                              </select>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeColumn(column.key)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Remove column"
                              aria-label={`Remove ${column.label} column`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                          <label className="mt-2 flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                            <input
                              type="checkbox"
                              checked={Boolean(column.editableByEmployee)}
                              onChange={(event) =>
                                updateColumn(column.key, {
                                  editableByEmployee: event.target.checked,
                                })
                              }
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            Employee can edit
                          </label>
                          <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-xs text-slate-500">
                            <input
                              type="checkbox"
                              checked={Boolean(column.isPerformanceMetric)}
                              onChange={(event) =>
                                updateColumn(column.key, {
                                  isPerformanceMetric: event.target.checked,
                                })
                              }
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            Performance metric
                          </label>
                        </th>
                      ))}
                      <th className="w-16 border-b border-slate-200 px-3 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, rowIndex) => (
                      <tr
                        key={row.rowId}
                        className="odd:bg-white even:bg-slate-50/60"
                      >
                        <td className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                          {rowIndex + 1}
                        </td>
                        {columns.map((column) => (
                          <td
                            key={column.key}
                            className="border-b border-slate-100 px-2 py-2"
                          >
                            {column.type === 'checkbox' ? (
                              <div className="flex justify-center">
                                <input
                                  type="checkbox"
                                  checked={Boolean(
                                    getCellValue(row, column.key),
                                  )}
                                  onChange={(event) =>
                                    updateCell(
                                      row.rowId,
                                      column.key,
                                      event.target.checked,
                                    )
                                  }
                                  className="h-5 w-5 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                  aria-label={`${column.label}, row ${rowIndex + 1}`}
                                />
                              </div>
                            ) : (
                              <input
                                className="w-full min-w-32 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                type={
                                  column.type === 'number'
                                    ? 'number'
                                    : column.type === 'date'
                                      ? 'date'
                                      : 'text'
                                }
                                value={getCellValue(row, column.key)}
                                onChange={(event) =>
                                  updateCell(
                                    row.rowId,
                                    column.key,
                                    event.target.value,
                                  )
                                }
                                aria-label={`${column.label}, row ${rowIndex + 1}`}
                              />
                            )}
                          </td>
                        ))}
                        <td className="border-b border-slate-100 px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(row.rowId)}
                            disabled={rows.length <= 1}
                            className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label={`Remove row ${rowIndex + 1}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={columns.length + 2}
                          className="px-4 py-8 text-center text-sm text-slate-500"
                        >
                          No rows added. Select Add row to create one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={14} /> Employee permissions are enforced by the
                backend when employees edit cells.
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedSheetId && (
                  <button
                    type="button"
                    onClick={exportSheet}
                    className={buttonSecondary}
                  >
                    <Download size={16} /> Export Excel
                  </button>
                )}
                <button
                  type="button"
                  onClick={saveSheet}
                  disabled={saving || !selectedEmployeeId}
                  className={buttonPrimary}
                >
                  <Save size={16} />{' '}
                  {saving
                    ? 'Saving...'
                    : selectedSheetId
                      ? 'Save changes'
                      : 'Create sheet'}
                </button>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total target
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-800">
                {metricSummary.available ? metricSummary.target : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Total actual
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-800">
                {metricSummary.available ? metricSummary.actual : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Target progress
              </p>
              <p className="mt-1 text-2xl font-bold text-blue-700">
                {metricSummary.available ? `${metricSummary.progress}%` : '—'}
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{ width: `${Math.min(metricSummary.progress, 100)}%` }}
                />
              </div>
              {!metricSummary.available && (
                <p className="mt-1 text-xs text-slate-400">
                  Add Target and Actual columns to calculate progress.
                </p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-blue-600" />
                <h2 className="text-lg font-semibold text-slate-800">
                  Employee updates & history
                </h2>
              </div>
              <button
                type="button"
                onClick={openHistory}
                disabled={!selectedSheetId || loadingHistory}
                className={buttonSecondary}
              >
                <RefreshCw
                  size={14}
                  className={loadingHistory ? 'animate-spin' : ''}
                />{' '}
                Refresh history
              </button>
            </div>
            {!selectedSheetId ? (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
                Create or open a sheet to view employee updates.
              </p>
            ) : loadingHistory ? (
              <p className="py-5 text-center text-sm text-slate-500">
                Loading history...
              </p>
            ) : history.length === 0 ? (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
                No updates recorded for this sheet yet.
              </p>
            ) : (
              <div className="max-h-80 overflow-auto">
                <table className="w-full min-w-155 text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Updated by</th>
                      <th className="px-3 py-2">Change</th>
                      <th className="px-3 py-2">Previous value</th>
                      <th className="px-3 py-2">New value</th>
                      <th className="px-3 py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((entry) => (
                      <tr
                        key={
                          entry._id || `${entry.updatedAt}-${entry.columnKey}`
                        }
                        className="border-t border-slate-100"
                      >
                        <td className="px-3 py-2 text-slate-700">
                          {entry.updatedBy?.name ||
                            entry.updatedBy?.email ||
                            entry.updatedByRole ||
                            'User'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {entry.description || entry.action || 'Updated sheet'}
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {entry.oldValue === undefined ||
                          entry.oldValue === null
                            ? '—'
                            : String(entry.oldValue)}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {entry.newValue === undefined ||
                          entry.newValue === null
                            ? '—'
                            : String(entry.newValue)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                          {formatDate(entry.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
