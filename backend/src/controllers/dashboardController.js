const taskModel = require('../models/task.model');
const dashboardModel = require('../models/dashboard.model');

async function getRealtime(req, res, next) {
  try {
    const data = await taskModel.computeRealtimeDashboard();
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

async function getTeamDay(req, res, next) {
  try {
    res.status(200).json(await dashboardModel.computeTeamDay());
  } catch (err) {
    next(err);
  }
}

module.exports = { getRealtime, getTeamDay };
