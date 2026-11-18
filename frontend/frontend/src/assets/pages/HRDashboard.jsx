import React, { useState, useEffect } from 'react';

//import React, { useState } from 'react';
import {
  ListTodo,
  ClipboardList,
  Users,
  UserRound,
  CalendarDays,
  ChartNoAxesCombined,
  LogOut,
  CheckCircle2,
  Timer,
  RefreshCw,
} from 'lucide-react';
import axios from 'axios';
//import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import HRMyTasks from '../components/hrmanager/HRMyTasks';
import HRAssignedTasks from '../components/hrmanager/HRAssignedTasks';
import HRAttendance from '../components/hrmanager/HRAttendance';
import AssignExistingClient from '../components/hrmanager/AssignExistingClient';
import HRNavbar from '../components/hrmanager/HRNavbar';

const sections = [
  ['my-tasks', 'My Tasks', ListTodo],
  ['assigned-tasks', 'Assigned Tasks', ClipboardList],
  ['users', 'User Registration', Users],
  ['clients', 'Assign Client', UserRound],
  ['attendance', 'Attendance', CalendarDays],
  ['performance', 'Employee Performance', ChartNoAxesCombined],
];

export default function HRManagerDashboard() {
  const [active, setActive] = useState('my-tasks');
  const [searchValue, setSearchValue] = useState('');
  const [searchResults, setSearchResults] = useState({
    tasks: [],
    users: [],
    clients: [],
  });

  // Search HR dashboard with debounce.
  useEffect(() => {
    const searchHR = async () => {
      if (!searchValue.trim()) {
        setSearchResults({
          tasks: [],
          users: [],
          clients: [],
        });
        return;
      }

      try {
        const token = localStorage.getItem('accessToken');

        const response = await axios.get(
          `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/hr-manager/search`,
          {
            params: { q: searchValue.trim() },
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        setSearchResults(response.data);
      } catch (error) {
        console.error(
          'HR SEARCH ERROR:',
          error.response?.data || error.message,
        );
      }
    };

    const timeout = setTimeout(searchHR, 300);

    return () => clearTimeout(timeout);
  }, [searchValue]);

  //const navigate = useNavigate();

  const navigate = useNavigate();

  const hrManager = (() => {
    try {
      const stored = localStorage.getItem('user');
      if (stored) return JSON.parse(stored);
      const token = localStorage.getItem('accessToken');
      if (!token) return null;
      const payload = token.split('.')[1];
      return payload
        ? JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
        : null;
    } catch {
      return null;
    }
  })();

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <HRNavbar
        hrManager={hrManager}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        notifications={[]}
        onLogout={handleLogout}
        onViewAllNotifications={() => setActive('attendance')}
      />
      <div className="md:flex">
        <aside className="w-full border-r border-slate-200 bg-white p-4 md:min-h-[calc(100vh-76px)] md:w-64">
          <h1 className="mb-5 text-xl font-bold text-slate-900">
            HR Manager Dashboard
          </h1>
          <nav className="grid grid-cols-2 gap-2 md:grid-cols-1">
            {sections.map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActive(id)}
                className={`flex items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${
                  active === id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50 md:mt-8"
          >
            <LogOut size={18} />
            Logout
          </button>
        </aside>
        <main className="min-w-0 flex-1 p-4 md:p-7">
          <h2 className="mb-5 text-2xl font-bold text-slate-900">
            {sections.find((s) => s[0] === active)?.[1]}
          </h2>
          {active === 'my-tasks' && (
            <HRMyTasks
              searchValue={searchValue}
              searchResults={searchResults}
            />
          )}
          {active === 'assigned-tasks' && (
            <HRAssignedTasks
              searchValue={searchValue}
              searchResults={searchResults}
            />
          )}
          {active === 'attendance' && (
            <HRAttendance searchValue={searchValue} />
          )}
          {active === 'users' && <RegisteredUsers searchValue={searchValue} />}
          {active === 'clients' && (
            <AssignExistingClient searchValue={searchValue} />
          )}
          {active === 'performance' && (
            <EmployeePerformance searchValue={searchValue} />
          )}
        </main>
      </div>
    </div>
  );
}

function RegisteredUsers() {
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [unifiedEditingId, setUnifiedEditingId] = useState(null);
  const [unifiedEditingRole, setUnifiedEditingRole] = useState('');
  const [unifiedEditingData, setUnifiedEditingData] = useState({
    name: '',
    email: '',
    dateOfJoining: '',
  });
  const [unifiedEditLoading, setUnifiedEditLoading] = useState(false);
  const [resetUser, setResetUser] = useState({ id: '', value: '' });

  const api = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(
    /\/$/,
    '',
  );

  const getConfig = () => {
    const token = localStorage.getItem('accessToken');

    if (!token) {
      throw new Error('Authentication token not found. Please log in again.');
    }

    return {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    };
  };

  const normalizeRole = (role = '') => {
    const normalized = role.toLowerCase().replace(/[\s-]/g, '_');
    return normalized === 'hrmanager' ? 'hr_manager' : normalized;
  };

  const employees = users.filter((u) => normalizeRole(u.role) === 'employee');

  const hrManagers = users.filter(
    (u) => normalizeRole(u.role) === 'hr_manager',
  );

  const loadUsers = async () => {
    try {
      setLoading(true);
      setError('');

      const axios = (await import('axios')).default;
      const response = await axios.get(`${api}/api/hr/users`, getConfig());

      const responseUsers = Array.isArray(response.data)
        ? response.data
        : response.data?.users || [];

      setUsers(responseUsers);
    } catch (err) {
      console.error('LOAD HR USERS ERROR:', err.response?.data || err.message);
      setError(
        err.response?.data?.message || err.message || 'Could not load users.',
      );
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    loadUsers();
  }, []);

  const handleUnifiedEdit = (user) => {
    setError('');
    setSuccess('');
    setUnifiedEditingId(user._id);
    setUnifiedEditingRole(normalizeRole(user.role));

    setUnifiedEditingData({
      name: user.name || '',
      email: user.email || '',
      dateOfJoining: user.dateOfJoining
        ? String(user.dateOfJoining).slice(0, 10)
        : '',
    });
  };

  const handleCancelUnifiedEdit = () => {
    setUnifiedEditingId(null);
    setUnifiedEditingRole('');
    setUnifiedEditingData({
      name: '',
      email: '',
      dateOfJoining: '',
    });
  };

  const handleSaveUnifiedEdit = async (user) => {
    const name = unifiedEditingData.name.trim();
    const email = unifiedEditingData.email.trim().toLowerCase();
    const dateOfJoining = unifiedEditingData.dateOfJoining;

    if (!name) {
      setError('Name is required.');
      return;
    }

    if (!email) {
      setError('Email is required.');
      return;
    }

    if (!dateOfJoining) {
      setError('Date of joining is required.');
      return;
    }

    try {
      setUnifiedEditLoading(true);
      setError('');
      setSuccess('');

      // ADD THIS DEBUG CODE HERE
      const userId = String(user._id || user.id || '').trim();

      console.log('USER UPDATE DEBUG:', {
        id: userId,
        length: userId.length,
        isValidMongoId: /^[a-fA-F0-9]{24}$/.test(userId),
        user,
      });

      const axios = (await import('axios')).default;

      const response = await axios.put(
        `${api}/api/hr/users/${encodeURIComponent(userId)}`,
        {
          name,
          email,
          dateOfJoining,
        },
        getConfig(),
      );

      const updatedUser =
        response.data?.user ||
        response.data?.employee ||
        response.data?.hrManager ||
        response.data;

      setUsers((previousUsers) =>
        previousUsers.map((item) =>
          String(item._id) === String(userId)
            ? {
                ...item,
                ...updatedUser,
                name,
                email,
                dateOfJoining,
              }
            : item,
        ),
      );

      handleCancelUnifiedEdit();
      setSuccess('User details updated successfully.');
    } catch (err) {
      console.error('UPDATE HR USER ERROR:', err.response?.data || err.message);

      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          'Could not update user details.',
      );
    } finally {
      setUnifiedEditLoading(false);
    }
  };

  const handleOpenResetPassword = (user) => {
    setError('');
    setSuccess('');
    setResetUser({ id: user._id, value: '' });
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();

    if (resetUser.value.length < 8) {
      setError('Password must contain at least 8 characters.');
      return;
    }

    try {
      const axios = (await import('axios')).default;

      await axios.put(
        `${api}/api/hr/users/${resetUser.id}/reset-password`,
        {
          // The backend controller should read newPassword.
          newPassword: resetUser.value,
        },
        getConfig(),
      );

      setResetUser({ id: '', value: '' });
      setError('');
      setSuccess('Password reset successfully.');
    } catch (err) {
      console.error(
        'HR RESET PASSWORD ERROR:',
        err.response?.data || err.message,
      );

      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          'Could not reset password.',
      );
    }
  };

  const editInputClass =
    'w-full min-w-[140px] rounded-md border border-blue-300 px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-200';

  const registeredUsers = [
    ...employees.map((user) => ({ ...user, role: 'employee' })),
    ...hrManagers.map((user) => ({ ...user, role: 'hr_manager' })),
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          HR can edit registered user details and reset passwords. New user
          registration is managed separately.
        </p>

        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh users'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
        >
          {success}
        </div>
      )}

      {/* Registered Users Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <h2 className="text-lg font-semibold text-slate-800">
            Registered Users
          </h2>

          <span className="text-sm text-slate-500">
            {employees.length + hrManagers.length} users
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-212.5 text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                {['Name', 'Email', 'Role', 'Date of Joining', 'Action'].map(
                  (heading) => (
                    <th
                      key={heading}
                      className="whitespace-nowrap px-4 py-3 font-semibold"
                    >
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {registeredUsers.map((user) => {
                const isEditing =
                  String(unifiedEditingId) === String(user._id) &&
                  unifiedEditingRole === user.role;

                return (
                  <tr key={user._id} className="transition hover:bg-slate-50">
                    {/* Name */}
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {isEditing ? (
                        <input
                          aria-label="Edit name"
                          value={unifiedEditingData.name}
                          onChange={(e) =>
                            setUnifiedEditingData((previous) => ({
                              ...previous,
                              name: e.target.value,
                            }))
                          }
                          className={editInputClass}
                        />
                      ) : (
                        user.name || '—'
                      )}
                    </td>

                    {/* Email */}
                    <td className="px-4 py-3 text-slate-600">
                      {isEditing ? (
                        <input
                          aria-label="Edit email"
                          type="email"
                          value={unifiedEditingData.email}
                          onChange={(e) =>
                            setUnifiedEditingData((previous) => ({
                              ...previous,
                              email: e.target.value,
                            }))
                          }
                          className={editInputClass}
                        />
                      ) : (
                        user.email || '—'
                      )}
                    </td>

                    {/* Role */}
                    <td className="px-4 py-3">
                      <span
                        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
                          user.role === 'hr_manager'
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {user.role === 'hr_manager' ? 'HR Manager' : 'Employee'}
                      </span>
                    </td>

                    {/* Date of Joining */}
                    <td className="px-4 py-3 text-slate-600">
                      {isEditing ? (
                        <input
                          aria-label="Edit date of joining"
                          type="date"
                          value={unifiedEditingData.dateOfJoining}
                          onChange={(e) =>
                            setUnifiedEditingData((previous) => ({
                              ...previous,
                              dateOfJoining: e.target.value,
                            }))
                          }
                          className={editInputClass}
                        />
                      ) : user.dateOfJoining ? (
                        new Date(user.dateOfJoining).toLocaleDateString()
                      ) : (
                        '—'
                      )}
                    </td>

                    {/* Actions */}
                    <td className="whitespace-nowrap px-4 py-3">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            disabled={unifiedEditLoading}
                            onClick={() => handleSaveUnifiedEdit(user)}
                            className="mr-2 rounded-lg border border-green-300 px-3 py-1.5 font-medium text-green-700 transition hover:bg-green-50 disabled:opacity-50"
                          >
                            {unifiedEditLoading ? 'Saving...' : 'Save'}
                          </button>

                          <button
                            type="button"
                            disabled={unifiedEditLoading}
                            onClick={handleCancelUnifiedEdit}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleUnifiedEdit(user)}
                          className="rounded-lg border border-blue-300 px-3 py-1.5 font-medium text-blue-700 transition hover:bg-blue-50"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {!loading && registeredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    No users found.
                  </td>
                </tr>
              )}

              {loading && registeredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-slate-500"
                  >
                    Loading registered users...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function EmployeePerformance() {
  const getCurrentMonth = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  };

  const [selectedMonth, setSelectedMonth] = React.useState(getCurrentMonth);
  const [performance, setPerformance] = React.useState([]);
  const [summary, setSummary] = React.useState({
    totalEmployees: 0,
    completedTasks: 0,
    totalTimeMinutes: 0,
  });
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  const api = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(
    /\/$/,
    '',
  );

  const fetchPerformance = async () => {
    try {
      setLoading(true);
      setError('');

      const token = localStorage.getItem('accessToken');

      if (!token) {
        throw new Error('Authentication token not found. Please log in again.');
      }

      const axios = (await import('axios')).default;

      const response = await axios.get(
        `${api}/api/hr/performance?month=${selectedMonth}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      setPerformance(response.data.performance || []);

      setSummary(
        response.data.summary || {
          totalEmployees: 0,
          completedTasks: 0,
          totalTimeMinutes: 0,
        },
      );
    } catch (err) {
      console.error(
        'EMPLOYEE PERFORMANCE ERROR:',
        err.response?.data || err.message,
      );

      setError(
        err.response?.data?.message ||
          err.message ||
          'Could not load employee performance.',
      );
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    fetchPerformance();
  }, [selectedMonth]);

  const formatTime = (minutes = 0) => {
    const total = Number(minutes) || 0;
    const hours = Math.floor(total / 60);
    const remainingMinutes = total % 60;

    if (hours === 0 && remainingMinutes === 0) return '0m';
    if (hours === 0) return `${remainingMinutes}m`;
    if (remainingMinutes === 0) return `${hours}h`;

    return `${hours}h ${remainingMinutes}m`;
  };

  const formatMonth = (month) => {
    if (!month) return '';
    const [year, monthNumber] = month.split('-');
    return new Date(Number(year), Number(monthNumber) - 1).toLocaleDateString(
      'en-US',
      {
        month: 'long',
        year: 'numeric',
      },
    );
  };

  const StatCard = ({ title, value, icon: Icon, iconStyle }) => (
    <div className="flex min-w-0 items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <h3 className="mt-3 text-3xl font-bold text-slate-900">{value}</h3>
      </div>

      <div
        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${iconStyle}`}
      >
        <Icon size={25} />
      </div>
    </div>
  );

  return (
    <section className="space-y-7">
      {/* Heading and controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-3xl font-bold text-slate-900">
            Employee Performance
          </h2>

          <p className="mt-1 text-base text-slate-500">
            Monitor completed tasks and total time spent by each employee.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label
              htmlFor="performance-month"
              className="text-sm font-semibold text-slate-700"
            >
              Select Month
            </label>

            <input
              id="performance-month"
              type="month"
              value={selectedMonth}
              max={getCurrentMonth()}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={fetchPerformance}
          disabled={loading}
          className="flex items-center justify-center gap-2 self-start rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 lg:self-center"
        >
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <StatCard
          title="Total Employees"
          value={summary.totalEmployees}
          icon={Users}
          iconStyle="bg-blue-50 text-blue-700"
        />

        <StatCard
          title="Completed Tasks"
          value={summary.completedTasks}
          icon={CheckCircle2}
          iconStyle="bg-green-50 text-green-600"
        />

        <StatCard
          title="Total Time Spent"
          value={formatTime(summary.totalTimeMinutes)}
          icon={Timer}
          iconStyle="bg-purple-50 text-purple-700"
        />
      </div>

      {/* Monthly performance table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">
              Monthly Employee Performance
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Completed tasks, pending tasks and average completion time.
            </p>

            <p className="mt-1 text-xs font-medium text-slate-400">
              {formatMonth(selectedMonth)}
            </p>
          </div>

          <span className="w-fit rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-600">
            {performance.length} Employees
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-262.5 text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th className="px-5 py-5 font-semibold">Employee</th>
                <th className="px-5 py-5 font-semibold">Email</th>
                <th className="px-5 py-5 text-center font-semibold">
                  Completed Tasks
                </th>
                <th className="px-5 py-5 text-center font-semibold">
                  Pending Tasks
                </th>
                <th className="px-5 py-5 text-center font-semibold">
                  Avg. Time / Task
                </th>
                <th className="px-5 py-5 font-semibold">Monthly Performance</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {performance.map((employee) => (
                <tr
                  key={employee.employeeId}
                  className="transition hover:bg-slate-50"
                >
                  {/* Employee */}
                  <td className="px-5 py-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-base font-semibold text-blue-600">
                        {employee.name?.charAt(0)?.toUpperCase() || 'E'}
                      </div>

                      <div>
                        <p className="whitespace-nowrap font-semibold text-slate-900">
                          {employee.name}
                        </p>
                        <p className="text-xs text-slate-400">Employee</p>
                      </div>
                    </div>
                  </td>

                  {/* Email */}
                  <td className="px-5 py-5 text-slate-600">
                    {employee.email || '—'}
                  </td>

                  {/* Completed */}
                  <td className="px-5 py-5 text-center">
                    <span className="inline-flex min-w-14 justify-center rounded-full bg-green-50 px-4 py-2 font-semibold text-green-700">
                      {employee.completed}
                    </span>
                  </td>

                  {/* Pending */}
                  <td className="px-5 py-5 text-center">
                    <span className="inline-flex min-w-14 justify-center rounded-full bg-orange-50 px-4 py-2 font-semibold text-orange-700">
                      {employee.pending}
                    </span>
                  </td>

                  {/* Average time */}
                  <td className="px-5 py-5 text-center">
                    <span className="inline-block whitespace-nowrap rounded-xl bg-purple-50 px-4 py-2 font-semibold text-purple-700">
                      {formatTime(employee.avgTimeMinutes)}
                    </span>
                  </td>

                  {/* Performance percentage */}
                  <td className="px-5 py-5">
                    <div className="min-w-36">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="font-bold text-slate-900">
                          {employee.performancePercent}%
                        </span>
                        <span className="text-xs text-slate-400">Score</span>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-orange-500 transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, employee.performancePercent),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && performance.length === 0 && !error && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-12 text-center text-slate-500"
                  >
                    No employee performance records found for this month.
                  </td>
                </tr>
              )}

              {loading && performance.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-12 text-center text-slate-500"
                  >
                    Loading employee performance...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
