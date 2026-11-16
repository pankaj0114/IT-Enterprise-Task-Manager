import React, { useState } from 'react';
import {
  ListTodo,
  ClipboardList,
  Users,
  UserRound,
  CalendarDays,
  ChartNoAxesCombined,
  LogOut,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import HRMyTasks from '../components/hrmanager/HRMyTasks';
import HRAssignedTasks from '../components/hrmanager/HRAssignedTasks';
import HRAttendance from '../components/hrmanager/HRAttendance';
import AssignExistingClient from '../components/hrmanager/AssignExistingClient';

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
  const navigate = useNavigate();

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="w-full border-r bg-white p-4 md:min-h-screen md:w-64">
        <h1 className="mb-5 text-xl font-bold">HR Manager Dashboard</h1>
        <nav className="grid grid-cols-2 gap-2 md:grid-cols-1">
          {sections.map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setActive(id)}
              className={`flex items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-semibold ${active === id ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'}`}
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
        <h2 className="mb-5 text-2xl font-bold">
          {sections.find((s) => s[0] === active)?.[1]}
        </h2>
        {active === 'my-tasks' && <HRMyTasks />}
        {active === 'assigned-tasks' && <HRAssignedTasks />}
        {active === 'attendance' && <HRAttendance />}
        {active === 'users' && <RegisteredUsers />}
        {active === 'clients' && <AssignExistingClient />}
        {active === 'performance' && <EmployeePerformance />}
      </main>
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
                {[
                  'Name',
                  'Email',
                  'Role',
                  'Date of Joining',
                  'Reset Password',
                  'Action',
                ].map((heading) => (
                  <th
                    key={heading}
                    className="whitespace-nowrap px-4 py-3 font-semibold"
                  >
                    {heading}
                  </th>
                ))}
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

                    {/* Reset Password */}
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleOpenResetPassword(user)}
                        className="whitespace-nowrap rounded-lg border border-amber-300 px-3 py-1.5 font-medium text-amber-700 transition hover:bg-amber-50"
                      >
                        Reset Password
                      </button>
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

      {/* Reset Password Form */}
      {resetUser.id && (
        <form
          onSubmit={handleResetPassword}
          className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              New password
            </label>

            <input
              type="password"
              minLength={8}
              required
              value={resetUser.value}
              onChange={(e) =>
                setResetUser((previous) => ({
                  ...previous,
                  value: e.target.value,
                }))
              }
              placeholder="Enter new password (minimum 8 characters)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-700"
            >
              Reset Password
            </button>

            <button
              type="button"
              onClick={() => setResetUser({ id: '', value: '' })}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function EmployeePerformance() {
  const [rows, setRows] = useState([]),
    [error, setError] = useState('');
  const api = import.meta.env.VITE_API_URL || 'http://localhost:5000';
  React.useEffect(() => {
    import('axios').then(({ default: axios }) =>
      axios
        .get(api + '/api/hr/performance', {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        })
        .then((r) => setRows(r.data.performance || []))
        .catch((e) =>
          setError(e.response?.data?.message || 'Could not load performance'),
        ),
    );
  }, []);
  return (
    <section className="rounded-2xl border bg-white p-4">
      <h3 className="mb-4 font-bold">Employee performance</h3>
      {error && <p className="text-rose-600">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-137.5 text-left text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="p-3">Employee</th>
              <th className="p-3">Tasks</th>
              <th className="p-3">Completed</th>
              <th className="p-3">In progress</th>
              <th className="p-3">Not started</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.employeeId} className="border-t">
                <td className="p-3">{r.name}</td>
                <td className="p-3">{r.totalTasks}</td>
                <td className="p-3">{r.completed}</td>
                <td className="p-3">{r.inProgress}</td>
                <td className="p-3">{r.notStarted}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
