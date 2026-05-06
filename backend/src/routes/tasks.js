const express = require('express');
const Task = require('../models/Task');
const { authenticate } = require('../middleware/auth');
const { getRedisClient } = require('../config/redis');
const logger = require('../config/logger');

const router = express.Router();

// All task routes require authentication
router.use(authenticate);

// GET /api/tasks - List user's tasks
router.get('/', async (req, res, next) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const filter = { userId: req.user._id };
    if (status) filter.status = status;

    const skip = (Number(page) - 1) * Number(limit);

    const [tasks, total] = await Promise.all([
      Task.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .select('-logs'),
      Task.countDocuments(filter),
    ]);

    res.json({
      tasks,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tasks/:id - Get task by ID
router.get('/:id', async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user._id });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ task });
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks - Create new task
router.post('/', async (req, res, next) => {
  try {
    const { title, inputText, operation } = req.body;

    if (!title || !inputText || !operation) {
      return res.status(400).json({ error: 'Title, inputText, and operation are required' });
    }

    const task = await Task.create({
      title,
      inputText,
      operation,
      userId: req.user._id,
      status: 'pending',
      logs: [{ level: 'info', message: 'Task created, waiting to be queued.' }],
    });

    logger.info(`Task created: ${task._id} by user ${req.user._id}`);
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks/:id/run - Push task to Redis queue
router.post('/:id/run', async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user._id });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (['running'].includes(task.status)) {
      return res.status(400).json({ error: 'Task is already running' });
    }

    // Reset task for re-run
    task.status = 'pending';
    task.result = null;
    task.error = null;
    task.startedAt = null;
    task.completedAt = null;
    task.logs = [{ level: 'info', message: 'Task queued for processing.' }];
    await task.save();

    // Push to Redis queue
    const redis = getRedisClient();
    const job = {
      taskId: task._id.toString(),
      operation: task.operation,
      inputText: task.inputText,
      enqueuedAt: new Date().toISOString(),
    };

    await redis.lpush('task_queue', JSON.stringify(job));
    logger.info(`Task ${task._id} pushed to queue`);

    res.json({ message: 'Task queued for processing', task });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/tasks/:id - Delete task
router.delete('/:id', async (req, res, next) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ message: 'Task deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
