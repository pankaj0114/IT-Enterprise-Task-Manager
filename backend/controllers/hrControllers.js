import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Task from '../models/Task.js';
import Client from '../models/Client.js';
import Attendance from '../models/Attendance.js';
import LeaveRequest from '../models/LeaveRequest.js';
import WfhRequest from '../models/WfhRequest.js';
import Notification from '../models/Notification.js';

const actor = (req) => req.user.id || req.user._id;

const userRole = (req) => String(req.user?.role || '').toLowerCase();

const isAdmin = (req) => ['admin', 'super_admin'].includes(userRole(req));
const validId = (id) => mongoose.Types.ObjectId.isValid(id);
const populateTasks = [
  { path: 'assignedBy', select: 'name email role' },
  { path: 'assignedTo', select: 'name email role' },
  { path: 'client', select: 'name companyName clientName' },
];

async function notify(recipient, sender, message, type = 'system') {
  if (!recipient || !sender) {
    throw new Error('Notification recipient and sender are required.');
  }

  return Notification.create({
    recipient,
    sender,
    message,
    type,
    isRead: false,
  });
}

async function notifyAdmins(sender, title, message, type = 'hr_activity') {
  const admins = await User.find({
    role: { $in: ['admin', 'Admin'] },
  }).select('_id');

  await Promise.all(
    admins.map((admin) => notify(admin._id, sender, message, type)),
  );
}

export const getHRUsers = async (req, res) => {
  try {
    const users = await User.find({ role: { $in: ['employee', 'hr_manager'] } })
      .select('-password -refreshToken')
      .sort({ createdAt: -1 });
    res.json({ success: true, users });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Failed to load users.' });
  }
};

export const updateHRUser = async (req, res) => {
  try {
    // Read the ID from the route parameter
    const userId = String(req.params.userId || req.params.id || '').trim();

    console.log('HR UPDATE USER DEBUG:', {
      params: req.params,
      receivedId: userId,
      length: userId.length,
    });

    if (!/^[a-fA-F0-9]{24}$/.test(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid MongoDB user ID.',
        receivedId: userId,
      });
    }

    const { name, email, dateOfJoining } = req.body;

    if (!name || !email || !dateOfJoining) {
      return res.status(400).json({
        success: false,
        message: 'Name, email and date of joining are required.',
      });
    }

    const existingUser = await User.findOne({
      email: email.trim().toLowerCase(),
      _id: { $ne: userId },
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email is already registered.',
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        dateOfJoining,
      },
      { new: true, runValidators: true },
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'User updated successfully.',
      user: updatedUser,
    });
  } catch (error) {
    console.error('UPDATE HR USER BACKEND ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to update user.',
      error: error.message,
    });
  }
};

export const resetHRUserPassword = async (req, res) => {
  try {
    const { userId } = req.params,
      { password } = req.body;
    if (!validId(userId))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid user ID.' });
    if (typeof password !== 'string' || password.length < 8)
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters.',
      });
    const user = await User.findById(userId);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: 'User not found.' });
    if (user.role !== 'employee')
      return res.status(403).json({
        success: false,
        message: 'HR can reset employee passwords only.',
      });
    user.password = await bcrypt.hash(password, 12);
    await user.save();
    await notifyAdmins(
      actor(req),
      'Employee password reset by HR',
      `HR reset the password for ${user.name} (${user.email}).`,
      'hr_activity',
    );
    res.json({ success: true, message: 'Password reset; admin notified.' });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to reset password.' });
  }
};

export const getHRMyTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ assignedTo: actor(req) })
      .populate(populateTasks)
      .sort({ createdAt: -1 });
    res.json({ success: true, tasks, count: tasks.length });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to load My Tasks.' });
  }
};
export const createHRMyTask = async (req, res) => {
  try {
    const { title, dueDate, issueDate, priority, remarks, client, assignedBy } =
      req.body;
    if (!title?.trim() || !dueDate)
      return res
        .status(400)
        .json({ success: false, message: 'Title and due date are required.' });
    if (client && !validId(client))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid client ID.' });
    let by = actor(req);
    if (assignedBy) {
      if (!validId(assignedBy))
        return res
          .status(400)
          .json({ success: false, message: 'Invalid assignedBy ID.' });
      if (!(await User.exists({ _id: assignedBy })))
        return res
          .status(404)
          .json({ success: false, message: 'Assigned By user not found.' });
      by = assignedBy;
    }
    const task = await Task.create({
      title: title.trim(),
      dueDate,
      issueDate: issueDate || new Date().toISOString().slice(0, 10),
      priority: priority || 'Medium',
      remarks: remarks || '',
      client: client || null,
      assignedBy: by,
      assignedTo: actor(req),
      status: 'Not Started',
    });
    res.status(201).json({
      success: true,
      task: await Task.findById(task._id).populate(populateTasks),
    });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to create My Task.' });
  }
};
export const getHRAssignedTasks = async (req, res) => {
  try {
    const tasks = await Task.find({ assignedBy: actor(req) })
      .populate(populateTasks)
      .sort({ createdAt: -1 });
    res.json({ success: true, tasks, count: tasks.length });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to load assigned tasks.' });
  }
};
export const createHRAssignedTask = async (req, res) => {
  try {
    const { title, assignedTo, dueDate, issueDate, priority, remarks, client } =
      req.body;
    if (!title?.trim() || !dueDate || !validId(assignedTo))
      return res.status(400).json({
        success: false,
        message: 'Title, due date and employee are required.',
      });
    if (!(await User.exists({ _id: assignedTo, role: 'employee' })))
      return res
        .status(400)
        .json({ success: false, message: 'Choose a valid employee.' });
    if (client && !validId(client))
      return res
        .status(400)
        .json({ success: false, message: 'Invalid client ID.' });
    const task = await Task.create({
      title: title.trim(),
      assignedTo,
      assignedBy: actor(req),
      dueDate,
      issueDate: issueDate || new Date().toISOString().slice(0, 10),
      priority: priority || 'Medium',
      remarks: remarks || '',
      client: client || null,
      status: 'Not Started',
    });
    res.status(201).json({
      success: true,
      task: await Task.findById(task._id).populate(populateTasks),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Failed to assign task.' });
  }
};

export const getHRClients = async (req, res) => {
  try {
    res.json({
      success: true,
      clients: await Client.find({}).sort({ name: 1 }),
    });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to load clients.' });
  }
};
export const assignExistingClient = async (req, res) => {
  try {
    const { clientId, employeeIds } = req.body;

    // Validate client ID
    if (!clientId || !mongoose.Types.ObjectId.isValid(clientId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid clientId is required.',
      });
    }

    // Validate employee selection
    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one employee.',
      });
    }

    // Validate employee IDs
    const invalidIds = employeeIds.some(
      (id) => !mongoose.Types.ObjectId.isValid(id),
    );

    if (invalidIds) {
      return res.status(400).json({
        success: false,
        message: 'One or more employee IDs are invalid.',
      });
    }

    // Confirm the client exists
    const client = await Client.findById(clientId);

    if (!client) {
      return res.status(404).json({
        success: false,
        message: 'Client not found.',
      });
    }

    // Confirm all selected users exist and are employees
    const uniqueEmployeeIds = [...new Set(employeeIds.map(String))];

    const employees = await User.find({
      _id: { $in: uniqueEmployeeIds },
      role: 'employee',
    }).select('_id');

    if (employees.length !== uniqueEmployeeIds.length) {
      return res.status(400).json({
        success: false,
        message:
          'One or more selected users do not exist or are not employees.',
      });
    }

    // Assign employees using the actual Client schema field
    client.assignedTo = uniqueEmployeeIds.map(
      (id) => new mongoose.Types.ObjectId(id),
    );

    await client.save();

    return res.status(200).json({
      success: true,
      message: 'Client assigned successfully.',
      client: await Client.findById(client._id).populate(
        'assignedTo',
        'name email role',
      ),
    });
  } catch (error) {
    console.error('assignExistingClient error:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to assign client.',
      error: error.message,
    });
  }
};

export const getHRAttendanceEmployees = async (req, res) => {
  try {
    res.json({
      success: true,
      employees: await User.find({ role: 'employee' })
        .select('name email role')
        .sort({ name: 1 }),
    });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to load employees.' });
  }
};
export const getHREmployeeAttendance = async (req, res) => {
  try {
    const { employeeId } = req.params,
      month = Number(req.query.month),
      year = Number(req.query.year);
    if (!validId(employeeId) || month < 1 || month > 12 || !year)
      return res.status(400).json({
        success: false,
        message: 'Valid employee, month and year required.',
      });
    const employee = await User.findOne({
      _id: employeeId,
      role: 'employee',
    }).select('name email');
    if (!employee)
      return res
        .status(404)
        .json({ success: false, message: 'Employee not found.' });
    const start = new Date(year, month - 1, 1),
      end = new Date(year, month, 1),
      prefix = `${year}-${String(month).padStart(2, '0')}`;
    const attendance = await Attendance.find({
      employee: employeeId,
      $or: [
        { date: { $gte: start, $lt: end } },
        { dateKey: { $gte: prefix + '-01', $lte: prefix + '-31' } },
      ],
    }).sort({ date: 1, dateKey: 1 });
    const summary = { WFO: 0, WFH: 0, LEAVE: 0 };
    attendance.forEach((a) => {
      if (summary[a.status] !== undefined) summary[a.status]++;
    });
    res.json({ success: true, employee, attendance, summary });
  } catch (e) {
    console.error(e);
    res.status(500).json({
      success: false,
      message: 'Failed to load attendance; check Attendance schema.',
    });
  }
};

export const getHRLeaveRequests = async (req, res) => {
  try {
    // Admin can see all leave requests.
    // HR can see employee leave requests only.
    const employeeFilter = isAdmin(req)
      ? {}
      : {
          employee: {
            $in: await User.find({ role: 'employee' }).distinct('_id'),
          },
        };

    const requests = await LeaveRequest.find(employeeFilter)
      .populate('employee', 'name email role')
      .populate('reviewedBy', 'name email role')
      .sort({ createdAt: -1 });

    return res.json({
      success: true,
      requests,
    });
  } catch (error) {
    console.error('GET HR LEAVE REQUESTS ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to load leave requests.',
    });
  }
};

export const reviewHRLeaveRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { action, comment = '' } = req.body;

    if (!validId(requestId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid leave request ID.',
      });
    }

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Action must be approve or reject.',
      });
    }

    const request = await LeaveRequest.findById(requestId).populate(
      'employee',
      'name email role',
    );

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Leave request not found.',
      });
    }

    // Only admin can approve or reject HR users' leave requests.
    if (
      !isAdmin(req) &&
      String(request.employee?.role || '').toLowerCase() !== 'employee'
    ) {
      return res.status(403).json({
        success: false,
        message: 'Only an admin can review HR leave requests.',
      });
    }

    if (request.status !== 'PENDING') {
      return res.status(409).json({
        success: false,
        message: 'Request already reviewed.',
      });
    }

    const hrManagerId = actor(req);

    const status = action === 'approve' ? 'APPROVED' : 'REJECTED';

    const word = action === 'approve' ? 'approved' : 'rejected';

    request.status = status;
    request.reviewedBy = hrManagerId;
    request.reviewedAt = new Date();
    request.adminComment = comment;

    await request.save();

    const employeeId = request.employee._id;
    const employeeName = request.employee.name || 'Employee';

    // Notify employee and admins
    try {
      await Promise.all([
        notify(
          employeeId,
          hrManagerId,
          `Your leave request from ${request.startDate} to ${request.endDate} was ${word} by HR.`,
          'leave_decision',
        ),

        notifyAdmins(
          hrManagerId,
          'Leave request reviewed by HR',
          `HR ${word} the leave request of ${employeeName} (${request.startDate} to ${request.endDate}).`,
          'leave_decision',
        ),
      ]);
    } catch (notificationError) {
      console.error('LEAVE NOTIFICATION ERROR:', notificationError);
    }

    return res.json({
      success: true,
      message: `Leave request ${word} successfully.`,
      request,
    });
  } catch (error) {
    console.error('HR LEAVE REVIEW ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to review leave request.',
    });
  }
};

export const getHRWfhRequests = async (req, res) => {
  try {
    // Admin can see all WFH requests.
    // HR can see employee WFH requests only.
    const employeeFilter = isAdmin(req)
      ? {}
      : {
          employee: {
            $in: await User.find({ role: 'employee' }).distinct('_id'),
          },
        };

    const requests = await WfhRequest.find(employeeFilter)
      .populate('employee', 'name email role')
      .populate('reviewedBy', 'name email role')
      .sort({ createdAt: -1 });

    return res.json({
      success: true,
      requests,
    });
  } catch (error) {
    console.error('GET HR WFH REQUESTS ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to load WFH requests.',
    });
  }
};

export const reviewHRWfhRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { action, comment = '' } = req.body;

    if (!validId(requestId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid WFH request ID.',
      });
    }

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Action must be approve or reject.',
      });
    }

    const request = await WfhRequest.findById(requestId).populate(
      'employee',
      'name email role',
    );

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'WFH request not found.',
      });
    }
    // Only admin can approve or reject HR users' WFH requests.
    if (
      !isAdmin(req) &&
      String(request.employee?.role || '').toLowerCase() !== 'employee'
    ) {
      return res.status(403).json({
        success: false,
        message: 'Only an admin can review HR WFH requests.',
      });
    }

    if (request.status !== 'PENDING') {
      return res.status(409).json({
        success: false,
        message: 'Request already reviewed.',
      });
    }

    const hrManagerId = actor(req);

    const status = action === 'approve' ? 'APPROVED' : 'REJECTED';

    const word = action === 'approve' ? 'approved' : 'rejected';

    request.status = status;
    request.reviewedBy = hrManagerId;
    request.reviewedAt = new Date();
    request.adminComment = comment;

    await request.save();

    const employeeId = request.employee._id;
    const employeeName = request.employee.name || 'Employee';

    // Notify employee and admins
    try {
      await Promise.all([
        notify(
          employeeId,
          hrManagerId,
          `Your WFH request from ${request.startDate} to ${request.endDate} was ${word} by HR.`,
          'wfh_decision',
        ),

        notifyAdmins(
          hrManagerId,
          'WFH request reviewed by HR',
          `HR ${word} the WFH request of ${employeeName} (${request.startDate} to ${request.endDate}).`,
          'wfh_decision',
        ),
      ]);
    } catch (notificationError) {
      console.error('WFH NOTIFICATION ERROR:', notificationError);
    }

    return res.json({
      success: true,
      message: `WFH request ${word} successfully.`,
      request,
    });
  } catch (error) {
    console.error('HR WFH REVIEW ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to review WFH request.',
    });
  }
};

export const getHREmployees = async (req, res) => {
  try {
    const employees = await User.find({
      role: 'employee',
    })
      .select('-password -refreshToken')
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      employees,
    });
  } catch (error) {
    console.error('Error fetching HR employees:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch employees.',
    });
  }
};

export const getEmployeePerformance = async (req, res) => {
  try {
    // Read selected month from frontend: YYYY-MM
    const { month } = req.query;

    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid month in YYYY-MM format.',
      });
    }

    const [year, monthNumber] = month.split('-').map(Number);

    // Start and end of the selected month (UTC)
    const startDate = new Date(Date.UTC(year, monthNumber - 1, 1));
    const endDate = new Date(Date.UTC(year, monthNumber, 1));

    // Get all registered employees
    const employees = await User.find({
      role: { $regex: /^employee$/i },
    }).select('_id name email role');

    const employeeIds = employees.map((employee) => employee._id);

    // Get tasks created during the selected month
    const tasks = await Task.find({
      assignedTo: { $in: employeeIds },
      createdAt: {
        $gte: startDate,
        $lt: endDate,
      },
    }).select('assignedTo status totalHours totalMinutes createdAt');

    // Prepare employee performance data
    const performance = employees.map((employee) => {
      const employeeTasks = tasks.filter(
        (task) => String(task.assignedTo) === String(employee._id),
      );

      const completedTasks = employeeTasks.filter(
        (task) => String(task.status).toLowerCase() === 'completed',
      );

      const pendingTasks = employeeTasks.length - completedTasks.length;

      // Calculate total time spent on completed tasks
      const totalTimeMinutes = completedTasks.reduce((total, task) => {
        const hours = Number(task.totalHours) || 0;
        const minutes = Number(task.totalMinutes) || 0;

        return total + hours * 60 + minutes;
      }, 0);

      // Average time per completed task
      const avgTimeMinutes =
        completedTasks.length > 0
          ? Math.round(totalTimeMinutes / completedTasks.length)
          : 0;

      // Completion percentage
      const performancePercent =
        employeeTasks.length > 0
          ? Math.round((completedTasks.length / employeeTasks.length) * 100)
          : 0;

      return {
        employeeId: employee._id,
        name: employee.name,
        email: employee.email,

        totalTasks: employeeTasks.length,
        completed: completedTasks.length,
        pending: pendingTasks,

        totalTimeMinutes,
        avgTimeMinutes,
        performancePercent,
      };
    });

    // Summary cards
    const summary = {
      totalEmployees: employees.length,

      completedTasks: performance.reduce(
        (total, employee) => total + employee.completed,
        0,
      ),

      totalTimeMinutes: performance.reduce(
        (total, employee) => total + employee.totalTimeMinutes,
        0,
      ),
    };

    return res.status(200).json({
      success: true,
      month,
      summary,
      performance,
    });
  } catch (error) {
    console.error('EMPLOYEE PERFORMANCE ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch employee performance.',
      error: error.message,
    });
  }
};

export const getHREmployeePerformance = async (req, res) => {
  try {
    const employees = await User.find({ role: 'employee' }).select(
      'name email',
    );
    const performance = await Promise.all(
      employees.map(async (employee) => {
        const tasks = await Task.find({ assignedTo: employee._id }).select(
          'status',
        );
        return {
          employeeId: employee._id,
          name: employee.name,
          email: employee.email,
          totalTasks: tasks.length,
          completed: tasks.filter((t) => t.status === 'Completed').length,
          inProgress: tasks.filter((t) => t.status === 'In Progress').length,
          notStarted: tasks.filter((t) => t.status === 'Not Started').length,
        };
      }),
    );
    res.json({ success: true, performance });
  } catch (e) {
    console.error(e);
    res
      .status(500)
      .json({ success: false, message: 'Failed to load performance.' });
  }
};
