import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';

export default function TaskModal({ task, onClose, onRun, onRefresh }) {
  const [running, setRunning] = useState(false);
  const [currentTask, setCurrentTask] = useState(task);

  useEffect(() => {
    setCurrentTask(task);
  }, [task]);

  // Auto-refresh when running/pending
  useEffect(() => {
    if (currentTask.status !== 'running' && currentTask.status !== 'pending') return;
    const interval = setInterval(async () => {
      try {
        await onRefresh();
      } catch (e) { /* ignore */ }
    }, 2000);
    return () => clearInterval(interval);
  }, [currentTask.status, onRefresh]);

  const handleRun = async () => {
    setRunning(true);
    try {
      await onRun();
      toast.success('Task queued!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRunning(false);
    }
  };

  const isWordCount = currentTask.operation === 'word_count' && currentTask.result;
  let wordCountData = null;
  if (isWordCount) {
    try { wordCountData = JSON.parse(currentTask.result); } catch (e) { /* ignore */ }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 680 }}>
        <div className="modal-header">
          <h2 className="modal-title" style={{ fontSize: '1rem' }}>{currentTask.title}</h2>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        {/* Meta row */}
        <div className="flex items-center gap-3" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          <span className={`badge badge-${currentTask.status}`}>
            <span className="badge-dot" />
            {currentTask.status}
          </span>
          <span className="task-operation">{currentTask.operation}</span>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-faint)', fontFamily: 'var(--font-mono)' }}>
            Created {new Date(currentTask.createdAt).toLocaleString()}
          </span>
          {currentTask.status !== 'running' && (
            <button
              className="btn btn-primary btn-sm"
              onClick={handleRun}
              disabled={running}
              style={{ marginLeft: 'auto' }}
            >
              {running ? <span className="spinner" /> : '▶ Run'}
            </button>
          )}
        </div>

        {/* Input */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ marginBottom: 6 }}>Input Text</label>
          <div style={{
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            padding: '10px 14px',
            fontSize: '0.85rem',
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-dim)',
            maxHeight: 100,
            overflowY: 'auto',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
          }}>
            {currentTask.inputText}
          </div>
        </div>

        {/* Result */}
        {currentTask.result && (
          <div style={{ marginBottom: 16 }}>
            <label style={{ marginBottom: 6 }}>Result</label>
            {wordCountData ? (
              <div className="grid-2" style={{ gap: 10 }}>
                {Object.entries(wordCountData).map(([key, val]) => (
                  <div key={key} style={{
                    background: 'var(--bg)',
                    border: '1px solid var(--green)',
                    borderRadius: 'var(--radius)',
                    padding: '10px 14px',
                  }}>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      {key.replace(/_/g, ' ')}
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--green)', marginTop: 2 }}>
                      {val}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="result-box">{currentTask.result}</div>
            )}
          </div>
        )}

        {/* Error */}
        {currentTask.error && (
          <div style={{ marginBottom: 16, background: 'var(--red-dim)', border: '1px solid var(--red)', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: '0.85rem', color: 'var(--red)', fontFamily: 'var(--font-mono)' }}>
            ⚠ {currentTask.error}
          </div>
        )}

        {/* Logs */}
        <div>
          <label style={{ marginBottom: 8 }}>
            Execution Logs
            <span style={{ marginLeft: 8, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
              ({(currentTask.logs || []).length} entries)
            </span>
          </label>
          <div className="log-container">
            {(currentTask.logs || []).length === 0 ? (
              <span style={{ color: 'var(--text-faint)' }}>No logs yet.</span>
            ) : (
              (currentTask.logs || []).map((log, i) => (
                <div key={i} className="log-entry">
                  <span className="log-time">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                  <span className={`log-level-${log.level}`}>[{log.level.toUpperCase()}]</span>
                  <span className="log-msg">{log.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
