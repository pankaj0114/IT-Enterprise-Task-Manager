import Task from '../models/Task.js';
import User from '../models/User.js';
import Client from '../models/Client.js';

// Escape special regex characters entered by the user.
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const searchHRDashboard = async (req, res) => {
  try {
    const hrId = req.user?.id || req.user?._id;
    const searchText = String(req.query.q || '').trim();

    if (!hrId) {
      return res.status(401).json({
        success: false,
        message: 'HR authentication required.',
      });
    }

    if (!searchText) {
      return res.status(200).json({
        success: true,
        tasks: [],
        users: [],
        clients: [],
      });
    }

    const regex = new RegExp(escapeRegex(searchText), 'i');

    // Find matching employees and HR users.
    const users = await User.find({
      role: { $in: ['employee', 'hr_manager'] },
      $or: [{ name: regex }, { email: regex }],
    })
      .select('name email role')
      .limit(30)
      .lean();

    // Find matching clients.
    const clients = await Client.find({
      $or: [{ name: regex }, { company: regex }, { email: regex }],
    })
      .select('name company email')
      .limit(30)
      .lean();

    const userIds = users.map((user) => user._id);
    const clientIds = clients.map((client) => client._id);

    // HR can search tasks assigned to them or assigned by them.
    const taskConditions = {
      $and: [
        {
          $or: [
            { assignedTo: hrId },
            { assignedBy: hrId },
            { createdBy: hrId },
          ],
        },
        {
          $or: [
            { title: regex },
            { status: regex },
            { remarks: regex },
            { assignedTo: { $in: userIds } },
            { assignedBy: { $in: userIds } },
            { client: { $in: clientIds } },
          ],
        },
      ],
    };

    const tasks = await Task.find(taskConditions)
      .populate('client', 'name company')
      .populate('assignedBy', 'name email role')
      .populate('assignedTo', 'name email role')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.status(200).json({
      success: true,
      search: searchText,
      tasks,
      users,
      clients,
    });
  } catch (error) {
    console.error('HR DASHBOARD SEARCH ERROR:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to search HR dashboard.',
      error: error.message,
    });
  }
};
