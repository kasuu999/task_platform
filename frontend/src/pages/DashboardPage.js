import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({ total: 0, pending: 0, running: 0, success: 0, failed: 0 });
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const { data } = await api.get('/tasks?limit=5');
        const tasks = data.tasks || [];
        setRecent(tasks);
        const counts = { total: data.pagination.total, pending: 0, running: 0, success: 0, failed: 0 };
        // Load all statuses
        const [p, r, s, f] = await Promise.all([
          api.get('/tasks?status=pending&limit=1'),
          api.get('/tasks?status=running&limit=1'),
          api.get('/tasks?status=success&limit=1'),
          api.get('/tasks?status=failed&limit=1'),
        ]);
        counts.pending = p.data.pagination.total;
        counts.running = r.data.pagination.total;
        counts.success = s.data.pagination.total;
        counts.failed = f.data.pagination.total;
        setStats(counts);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    load();
    const interval = setInterval(load, 8000);
    return () => clearInterval(interval);
  }, []);

  const statusColor = { pending: 'var(--yellow)', running: 'var(--accent)', success: 'var(--green)', failed: 'var(--red)' };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Welcome back, {user?.name?.split(' ')[0]} 👋</h1>
        <p className="page-subtitle">Here's what's happening with your tasks today.</p>
      </div>

      {/* Stats */}
      <div className="grid-4" style={{ marginBottom: 24 }}>
        {[
          { label: 'Total Tasks', value: stats.total, color: 'var(--text)' },
          { label: 'Running', value: stats.running, color: 'var(--accent)' },
          { label: 'Completed', value: stats.success, color: 'var(--green)' },
          { label: 'Failed', value: stats.failed, color: 'var(--red)' },
        ].map(({ label, value, color }) => (
          <div className="stat-card" key={label}>
            <div className="stat-label">{label}</div>
            <div className="stat-value" style={{ color }}>{loading ? '—' : value}</div>
          </div>
        ))}
      </div>

      {/* Recent tasks */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 style={{ fontWeight: 800, fontSize: '1rem', letterSpacing: '-0.02em' }}>Recent Tasks</h2>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/tasks')}>View all →</button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-dim)' }}>
            <div className="spinner" style={{ width: 24, height: 24 }} />
          </div>
        ) : recent.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">⚡</div>
            <h3>No tasks yet</h3>
            <p>Create your first task to get started</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => navigate('/tasks')}>
              Create Task
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {recent.map((task) => (
              <div
                key={task._id}
                className="task-card"
                onClick={() => navigate('/tasks')}
                style={{ cursor: 'pointer' }}
              >
                <div className="task-card-header">
                  <div>
                    <div className="task-title">{task.title}</div>
                    <div className="task-meta">
                      <span className="task-operation">{task.operation}</span>
                      <span>{new Date(task.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <span className={`badge badge-${task.status}`}>
                    <span className="badge-dot" />
                    {task.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
