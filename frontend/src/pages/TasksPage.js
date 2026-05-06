import React, { useState, useEffect, useCallback } from 'react';
import api from '../utils/api';
import toast from 'react-hot-toast';
import TaskModal from '../components/TaskModal';
import CreateTaskModal from '../components/CreateTaskModal';

const OPERATIONS = [
  { value: 'uppercase', label: 'UPPERCASE', description: 'Convert text to uppercase' },
  { value: 'lowercase', label: 'lowercase', description: 'Convert text to lowercase' },
  { value: 'reverse', label: 'esreveR', description: 'Reverse the string' },
  { value: 'word_count', label: 'Word Count', description: 'Analyze word statistics' },
];

export default function TasksPage() {
  const [tasks, setTasks] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [runningTasks, setRunningTasks] = useState(new Set());

  const fetchTasks = useCallback(async (page = 1) => {
    try {
      const params = new URLSearchParams({ page, limit: 10 });
      if (statusFilter) params.set('status', statusFilter);
      const { data } = await api.get(`/tasks?${params}`);
      setTasks(data.tasks);
      setPagination(data.pagination);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    setLoading(true);
    fetchTasks(1);
  }, [fetchTasks]);

  // Poll for running tasks
  useEffect(() => {
    const hasRunning = tasks.some(t => t.status === 'pending' || t.status === 'running');
    if (!hasRunning) return;
    const interval = setInterval(() => fetchTasks(pagination.page), 3000);
    return () => clearInterval(interval);
  }, [tasks, pagination.page, fetchTasks]);

  const handleRun = async (taskId, e) => {
    e.stopPropagation();
    setRunningTasks(prev => new Set([...prev, taskId]));
    try {
      await api.post(`/tasks/${taskId}/run`);
      toast.success('Task queued!');
      await fetchTasks(pagination.page);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRunningTasks(prev => { const s = new Set(prev); s.delete(taskId); return s; });
    }
  };

  const handleDelete = async (taskId, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this task?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      toast.success('Task deleted');
      fetchTasks(pagination.page);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreated = (task) => {
    setShowCreate(false);
    toast.success('Task created!');
    fetchTasks(1);
  };

  const handleTaskClick = async (task) => {
    try {
      const { data } = await api.get(`/tasks/${task._id}`);
      setSelectedTask(data.task);
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <div>
          <h1 className="page-title">Tasks</h1>
          <p className="page-subtitle">{pagination.total} total tasks</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
          + New Task
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-2" style={{ marginBottom: 20 }}>
        {['', 'pending', 'running', 'success', 'failed'].map((s) => (
          <button
            key={s || 'all'}
            onClick={() => setStatusFilter(s)}
            className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : 'btn-ghost'}`}
          >
            {s || 'All'}
          </button>
        ))}
      </div>

      {/* Task list */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <div className="spinner" style={{ width: 32, height: 32 }} />
        </div>
      ) : tasks.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">⚡</div>
          <h3>No tasks {statusFilter ? `with status "${statusFilter}"` : 'yet'}</h3>
          <p>Create your first AI task to get started</p>
          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowCreate(true)}>
            Create Task
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tasks.map((task) => (
            <div key={task._id} className="task-card" onClick={() => handleTaskClick(task)}>
              <div className="task-card-header">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="task-title">{task.title}</div>
                  <div className="task-meta">
                    <span className="task-operation">{task.operation}</span>
                    <span>{new Date(task.createdAt).toLocaleString()}</span>
                    {task.status === 'success' && task.completedAt && (
                      <span style={{ color: 'var(--text-faint)' }}>
                        {Math.round((new Date(task.completedAt) - new Date(task.startedAt)) / 1000)}s
                      </span>
                    )}
                  </div>
                  <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {task.inputText?.substring(0, 80)}{task.inputText?.length > 80 ? '…' : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <span className={`badge badge-${task.status}`}>
                    <span className="badge-dot" />
                    {task.status}
                  </span>
                  {task.status !== 'running' && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={(e) => handleRun(task._id, e)}
                      disabled={runningTasks.has(task._id)}
                    >
                      {runningTasks.has(task._id) ? <span className="spinner" /> : '▶ Run'}
                    </button>
                  )}
                  <button className="btn btn-danger btn-sm" onClick={(e) => handleDelete(task._id, e)}>
                    ✕
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.pages > 1 && (
        <div className="flex items-center justify-between" style={{ marginTop: 20 }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-dim)' }}>
            Page {pagination.page} of {pagination.pages}
          </span>
          <div className="flex gap-2">
            <button
              className="btn btn-ghost btn-sm"
              disabled={pagination.page <= 1}
              onClick={() => fetchTasks(pagination.page - 1)}
            >
              ← Prev
            </button>
            <button
              className="btn btn-ghost btn-sm"
              disabled={pagination.page >= pagination.pages}
              onClick={() => fetchTasks(pagination.page + 1)}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {showCreate && (
        <CreateTaskModal
          operations={OPERATIONS}
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}
      {selectedTask && (
        <TaskModal
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onRun={async () => {
            await api.post(`/tasks/${selectedTask._id}/run`);
            const { data } = await api.get(`/tasks/${selectedTask._id}`);
            setSelectedTask(data.task);
            fetchTasks(pagination.page);
          }}
          onRefresh={async () => {
            const { data } = await api.get(`/tasks/${selectedTask._id}`);
            setSelectedTask(data.task);
          }}
        />
      )}
    </div>
  );
}
