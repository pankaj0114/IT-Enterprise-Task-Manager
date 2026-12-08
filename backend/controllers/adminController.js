// controllers/adminController.js

import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Client from '../models/Client.js';
import Task from '../models/Task.js';
import mongoose from 'mongoose';

export const registerEmployee = async (req, res) => {
  try {
    const { name, email, password, confirmPassword, dateOfJoining } = req.body;

    if (!name || !email || !password || !confirmPassword || !dateOfJoining) {
      return res.status(400).json({
        message: 'All fields are required',
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        message: 'Passwords do not match',
      });
    }

    const existingUser = await User.findOne({
      email: email.toLowerCase().trim(),
    });

    if (existingUser) {
      return res.status(400).json({
        message: 'Email already exists',
      });
    }

    // Hash password before saving
    const hashedPassword = await bcrypt.hash(password, 10);

    const employee = new User({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role: 'employee',
      dateOfJoining,
    });

    await employee.save();

    return res.status(201).json({
      message: 'Employee registered successfully',

      employee: {
        _id: employee._id,
        name: employee.name,
        email: employee.email,
        dateOfJoining: employee.dateOfJoining,

        // Only for immediate frontend display
        passwordForDisplay: password,
      },
    });
  } catch (error) {
    console.error('Register employee error:', error);

    return res.status(500).json({
      message: 'Server error while registering employee',
    });
  }
};

export const getEmployees = async (req, res) => {
  try {
    const employees = await User.find({
      role: { $in: ['employee', 'hr_manager'] },
    }).select('name email dateOfJoining role isActive');

    res.status(200).json(employees);
  } catch (error) {
    console.error('Error fetching employees:', error);

    res.status(500).json({
      message: 'Failed to fetch employees',
    });
  }
};

export const createClient = async (req, res) => {
  try {
    const { name, email, company } = req.body;

    if (!name || !email || !company) {
      return res.status(400).json({
        message: 'Client name, email and company are required.',
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const existingClient = await Client.findOne({
      email: normalizedEmail,
    });

    if (existingClient) {
      return res.status(400).json({
        message: 'A client with this email already exists.',
      });
    }

    const client = new Client({
      name: name.trim(),
      email: normalizedEmail,
      company: company.trim(),
      assignedTo: [],
    });

    await client.save();

    return res.status(201).json({
      message: 'Client created successfully.',
      client,
    });
  } catch (error) {
    console.error('Create client error:', error);

    return res.status(500).json({
      message: 'Failed to create client.',
    });
  }
};

export const assignClientToEmployees = async (req, res) => {
  try {
    const { clientId, employeeIds } = req.body;

    console.log('Assign client request:', {
      clientId,
      employeeIds,
    });

    // Validate client ID
    if (!clientId || !mongoose.Types.ObjectId.isValid(clientId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid client ID is required.',
      });
    }

    // Validate selected users
    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Select at least one Employee or HR Manager.',
      });
    }

    // Validate all user IDs
    const invalidIds = employeeIds.filter(
      (id) => !mongoose.Types.ObjectId.isValid(id),
    );

    if (invalidIds.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'One or more selected user IDs are invalid.',
        invalidIds,
      });
    }

    // Remove duplicate IDs
    const uniqueUserIds = [...new Set(employeeIds.map((id) => String(id)))];

    // Find selected Employees AND HR Managers
    const validUsers = await User.find({
      _id: { $in: uniqueUserIds },
      role: { $in: ['employee', 'hr_manager'] },
    }).select('_id name email role');

    // Verify that every selected ID belongs to an allowed role
    if (validUsers.length !== uniqueUserIds.length) {
      const validIds = new Set(validUsers.map((user) => String(user._id)));

      const rejectedIds = uniqueUserIds.filter((id) => !validIds.has(id));

      return res.status(400).json({
        success: false,
        message:
          'One or more selected users are invalid. Only Employees and HR Managers can be assigned clients.',
        rejectedIds,
      });
    }

    // Find client
    const client = await Client.findById(clientId);

    if (!client) {
      return res.status(404).json({
        success: false,
        message: 'Client not found.',
      });
    }

    // Assign client to selected Employees and HR Managers
    // This replaces the previous assignment.
    client.assignedTo = validUsers.map((user) => user._id);

    await client.save();

    // Return updated client with assigned user details
    const updatedClient = await Client.findById(client._id).populate(
      'assignedTo',
      'name email role',
    );

    // Emit dashboard update if Socket.IO is configured
    const io = req.app.get('io');

    if (io) {
      io.emit('dashboardUpdated', {
        section: 'clients',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Client assigned successfully.',
      client: updatedClient,
    });
  } catch (error) {
    console.error('Assign client error:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to assign client.',
      error: error.message,
    });
  }
};

export const getAdminClients = async (req, res) => {
  try {
    const clients = await Client.find()
      .populate('assignedTo', 'name email role')
      .sort({ createdAt: -1 });

    return res.status(200).json(clients);
  } catch (error) {
    console.error('Error fetching admin clients:', error);

    return res.status(500).json({
      message: 'Failed to fetch clients',
      error: error.message,
    });
  }
};

export const getAllAdminTasks = async (req, res) => {
  try {
    const tasks = await Task.find()
      .populate('assignedBy', 'name email')
      .populate('assignedTo', 'name email')
      .populate('client', 'name company')
      .sort({ createdAt: -1 });

    return res.status(200).json(tasks);
  } catch (error) {
    console.error('Get all admin tasks error:', error);

    return res.status(500).json({
      message: 'Failed to fetch all tasks',
    });
  }
};

export const deleteAdminTask = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        message: 'Task ID is required',
      });
    }

    const task = await Task.findById(id);

    if (!task) {
      return res.status(404).json({
        message: 'Task not found',
      });
    }

    await Task.findByIdAndDelete(id);

    return res.status(200).json({
      message: 'Task deleted successfully',
      taskId: id,
    });
  } catch (error) {
    console.error('Delete admin task error:', error);

    return res.status(500).json({
      message: 'Failed to delete task',
    });
  }
};

// ==========================================
// GET EMPLOYEE PERFORMANCE
// ==========================================

export const getEmployeePerformance = async (req, res) => {
  try {
    const { month } = req.query;

    // Expected format: YYYY-MM
    const selectedMonth = month || new Date().toISOString().slice(0, 7);

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(selectedMonth)) {
      return res.status(400).json({
        message: 'Invalid month. Use YYYY-MM format.',
      });
    }

    const [year, monthNumber] = selectedMonth.split('-').map(Number);

    const startDate = new Date(year, monthNumber - 1, 1);
    const endDate = new Date(year, monthNumber, 1);

    // Get all employees
    const employees = await User.find({
      role: { $in: ['employee', 'hr_manager'] },
    }).select('_id name email');

    const employeeIds = employees.map((employee) => employee._id);

    // Completed tasks during selected month
    const completedData = await Task.aggregate([
      {
        $match: {
          assignedTo: { $in: employeeIds },
          status: 'Completed',
          updatedAt: {
            $gte: startDate,
            $lt: endDate,
          },
        },
      },
      {
        $group: {
          _id: '$assignedTo',

          completedTasks: {
            $sum: 1,
          },

          totalMinutesSpent: {
            $sum: {
              $add: [
                {
                  $multiply: [{ $ifNull: ['$totalHours', 0] }, 60],
                },
                { $ifNull: ['$totalMinutes', 0] },
              ],
            },
          },
        },
      },
    ]);

    // Pending tasks created during selected month
    const pendingData = await Task.aggregate([
      {
        $match: {
          assignedTo: { $in: employeeIds },

          status: {
            $in: ['Not Started', 'In Progress'],
          },

          createdAt: {
            $gte: startDate,
            $lt: endDate,
          },
        },
      },
      {
        $group: {
          _id: '$assignedTo',

          pendingTasks: {
            $sum: 1,
          },
        },
      },
    ]);

    const completedMap = new Map(
      completedData.map((item) => [String(item._id), item]),
    );

    const pendingMap = new Map(
      pendingData.map((item) => [String(item._id), item]),
    );

    const result = employees.map((employee) => {
      const id = String(employee._id);

      const completed = completedMap.get(id) || {};
      const pending = pendingMap.get(id) || {};

      const completedTasks = completed.completedTasks || 0;

      const pendingTasks = pending.pendingTasks || 0;

      const totalMinutesSpent = completed.totalMinutesSpent || 0;

      // Average time per completed task
      const averageMinutes =
        completedTasks > 0 ? Math.round(totalMinutesSpent / completedTasks) : 0;

      const averageHours = Math.floor(averageMinutes / 60);

      const remainingMinutes = averageMinutes % 60;

      // Monthly completion performance
      const totalTasks = completedTasks + pendingTasks;

      const performance =
        totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        employeeId: employee._id,
        name: employee.name,
        email: employee.email,

        completedTasks,
        pendingTasks,
        totalTasks,

        totalMinutesSpent,
        averageMinutes,

        averageTime:
          completedTasks > 0 ? `${averageHours}h ${remainingMinutes}m` : '—',

        performance,
      };
    });

    // Highest performance first
    result.sort(
      (a, b) =>
        b.performance - a.performance || b.completedTasks - a.completedTasks,
    );

    return res.status(200).json({
      month: selectedMonth,
      employees: result,
    });
  } catch (error) {
    console.error('Employee performance error:', error);

    return res.status(500).json({
      message: 'Failed to fetch employee performance.',
    });
  }
};

export const resetEmployeePassword = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { newPassword } = req.body;

    if (!newPassword) {
      return res.status(400).json({
        message: 'New password is required',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message: 'Password must be at least 6 characters long',
      });
    }

    const employee = await User.findById(employeeId);

    if (!employee) {
      return res.status(404).json({
        message: 'Employee not found',
      });
    }

    // Make sure admin can only reset employee passwords
    if (employee.role !== 'employee') {
      return res.status(403).json({
        message: 'You can only reset employee passwords',
      });
    }

    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    employee.password = hashedPassword;

    await employee.save();

    return res.status(200).json({
      message: 'Employee password reset successfully',
    });
  } catch (error) {
    console.error('RESET EMPLOYEE PASSWORD ERROR:', error);

    return res.status(500).json({
      message: 'Failed to reset employee password',
      error: error.message,
    });
  }
};

export const updateEmployee = async (req, res) => {
  try {
    const { employeeId } = req.params;

    const { name, email, dateOfJoining } = req.body;

    if (!employeeId) {
      return res.status(400).json({
        message: 'Employee ID is required.',
      });
    }

    if (!name || !name.trim()) {
      return res.status(400).json({
        message: 'Employee name is required.',
      });
    }

    if (!email || !email.trim()) {
      return res.status(400).json({
        message: 'Employee email is required.',
      });
    }

    if (!dateOfJoining) {
      return res.status(400).json({
        message: 'Date of joining is required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check whether another employee already uses this email
    const existingEmployee = await User.findOne({
      email: normalizedEmail,
      _id: { $ne: employeeId },
    });

    if (existingEmployee) {
      return res.status(409).json({
        message: 'Another employee already uses this email.',
      });
    }

    const employee = await User.findById(employeeId);

    if (!employee) {
      return res.status(404).json({
        message: 'Employee not found.',
      });
    }

    employee.name = name.trim();
    employee.email = normalizedEmail;
    employee.dateOfJoining = dateOfJoining;

    await employee.save();

    return res.status(200).json({
      message: 'Employee details updated successfully.',
      employee: {
        _id: employee._id,
        name: employee.name,
        email: employee.email,
        dateOfJoining: employee.dateOfJoining,
        role: employee.role,
      },
    });
  } catch (error) {
    console.error('UPDATE EMPLOYEE ERROR:', error);

    return res.status(500).json({
      message: 'Failed to update employee details.',
      error: error.message,
    });
  }
};

export const deleteEmployee = async (req, res) => {
  try {
    const employeeId = req.params.id;

    if (!employeeId) {
      return res.status(400).json({
        success: false,
        message: 'Employee ID is required',
      });
    }

    // Only admin can delete employees
    if (req.user?.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Only admin can delete employees',
      });
    }

    const employee = await User.findById(employeeId);

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found',
      });
    }

    // Prevent admin from deleting another admin
    if (employee.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin users cannot be deleted from this section',
      });
    }

    await User.findByIdAndDelete(employeeId);

    return res.status(200).json({
      success: true,
      message: 'Employee deleted successfully',
      employeeId,
    });
  } catch (error) {
    console.error('DELETE EMPLOYEE ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to delete employee',
      error: error.message,
    });
  }
};

// ==========================================
// REGISTER HR MANAGER
// ==========================================

export const registerHrManager = async (req, res) => {
  try {
    const { name, email, password, confirmPassword, dateOfJoining } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'HR Manager name is required.',
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'HR Manager email is required.',
      });
    }

    if (!password) {
      return res.status(400).json({
        success: false,
        message: 'Password is required.',
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    if (!dateOfJoining) {
      return res.status(400).json({
        success: false,
        message: 'Date of joining is required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'A user with this email already exists.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const hrManager = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: 'hr_manager',
      dateOfJoining,
    });

    const safeHrManager = hrManager.toObject();

    delete safeHrManager.password;

    const io = req.app.get('io');

    if (io) {
      io.emit('hrManagersUpdated');

      io.emit('dashboardUpdated', {
        section: 'hrManagers',
      });
    }

    return res.status(201).json({
      success: true,
      message: 'HR Manager registered successfully.',
      hrManager: safeHrManager,
    });
  } catch (error) {
    console.error('REGISTER HR MANAGER ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to register HR Manager.',
      error: error.message,
    });
  }
};

// ==========================================
// GET HR MANAGERS
// ==========================================

export const getHrManagers = async (req, res) => {
  try {
    const hrManagers = await User.find({
      role: 'hr_manager',
    })
      .select('-password')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      hrManagers,
    });
  } catch (error) {
    console.error('GET HR MANAGERS ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch HR Managers.',
      error: error.message,
    });
  }
};

// ==========================================
// UPDATE HR MANAGER
// ==========================================

export const updateHrManager = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, dateOfJoining } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'HR Manager name is required.',
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'HR Manager email is required.',
      });
    }

    if (!dateOfJoining) {
      return res.status(400).json({
        success: false,
        message: 'Date of joining is required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      email: normalizedEmail,
      _id: { $ne: id },
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'Another user already uses this email.',
      });
    }

    const hrManager = await User.findOneAndUpdate(
      {
        _id: id,
        role: 'hr_manager',
      },
      {
        $set: {
          name: name.trim(),
          email: normalizedEmail,
          dateOfJoining,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    ).select('-password');

    if (!hrManager) {
      return res.status(404).json({
        success: false,
        message: 'HR Manager not found.',
      });
    }

    const io = req.app.get('io');

    if (io) {
      io.emit('hrManagersUpdated');

      io.emit('dashboardUpdated', {
        section: 'hrManagers',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'HR Manager updated successfully.',
      hrManager,
    });
  } catch (error) {
    console.error('UPDATE HR MANAGER ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to update HR Manager.',
      error: error.message,
    });
  }
};

// ==========================================
// DELETE HR MANAGER
// ==========================================

export const deleteHrManager = async (req, res) => {
  try {
    const { id } = req.params;

    const hrManager = await User.findOneAndDelete({
      _id: id,
      role: 'hr_manager',
    });

    if (!hrManager) {
      return res.status(404).json({
        success: false,
        message: 'HR Manager not found.',
      });
    }

    const io = req.app.get('io');

    if (io) {
      io.emit('hrManagersUpdated');

      io.emit('dashboardUpdated', {
        section: 'hrManagers',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'HR Manager deleted successfully.',
      hrManagerId: id,
    });
  } catch (error) {
    console.error('DELETE HR MANAGER ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to delete HR Manager.',
      error: error.message,
    });
  }
};

export const resetHrManagerPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({
        message: 'Password must be at least 6 characters long.',
      });
    }

    const hrManager = await User.findOne({
      _id: id,
      role: 'hr_manager',
    });

    if (!hrManager) {
      return res.status(404).json({
        message: 'HR Manager not found.',
      });
    }

    hrManager.password = await bcrypt.hash(newPassword, 10);
    await hrManager.save();

    return res.status(200).json({
      message: 'HR Manager password reset successfully.',
    });
  } catch (error) {
    console.error('Reset HR Manager password error:', error);

    return res.status(500).json({
      message: 'Failed to reset HR Manager password.',
    });
  }
};
