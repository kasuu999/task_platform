import React, { useState } from 'react';
import api from '../utils/api';
import toast from 'react-hot-toast';

export default function CreateTaskModal({ operations, onClose, onCreated }) {
  const [form, setForm] = useState({ title: '', inputText: '', operation: 'uppercase' });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.inputText.trim()) {
      return toast.error('All fields are required');
    }
    setLoading(true);
    try {
      const { data } = await api.post('/tasks', form);
      onCreated(data.task);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Create New Task</h2>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Task Title</label>
            <input
              name="title"
              placeholder="E.g., Convert product descriptions"
              value={form.title}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label>Operation</label>
            <select name="operation" value={form.operation} onChange={handleChange}>
              {operations.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label} — {op.description}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Input Text</label>
            <textarea
              name="inputText"
              placeholder="Enter the text you want to process..."
              value={form.inputText}
              onChange={handleChange}
              required
              style={{ minHeight: 120 }}
            />
          </div>

          <div className="flex gap-2" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} style={{ flex: 1 }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading} style={{ flex: 1 }}>
              {loading ? <span className="spinner" /> : '+ Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
