import React, { useState } from 'react';
import api from '../api/axios';
import { useNavigate, Link } from 'react-router-dom';

function Register() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim();
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setError('Name must be between 2 and 50 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (
      formData.password.length < 8 ||
      formData.password.length > 64 ||
      !/^(?=.*[A-Za-z])(?=.*\d)/.test(formData.password)
    ) {
      setError('Password must be 8-64 characters and include at least one letter and one number.');
      return;
    }

    setLoading(true);

    try {
      await api.post('/api/register', {
        name: trimmedName,
        email: trimmedEmail,
        password: formData.password,
      });
      setSuccess('Registered successfully!');
      setTimeout(() => {
        navigate('/');
      }, 1200);
    } catch (err) {
      const msg =
        err.response?.data?.message || 'Registration failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        {/* Brand */}
        <div className="auth-logo">
          <div className="auth-logo-icon">ðŸ”</div>
          <span className="auth-logo-text">Lost &amp; Found</span>
        </div>
        <h2>Create Account</h2>
        <p className="auth-subtitle">Join your campus Lost &amp; Found portal</p>

        {/* Alerts */}
        {error && <div className="alert alert-error">âš ï¸ {error}</div>}
        {success && <div className="alert alert-success">âœ… {success}</div>}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="reg-name">Full Name</label>
            <input
              id="reg-name"
              type="text"
              name="name"
              placeholder="Enter your full name"
              value={formData.name}
              onChange={handleChange}
              required
              autoComplete="name"
            />
          </div>

          <div className="form-group">
            <label htmlFor="reg-email">Email Address</label>
            <input
              id="reg-email"
              type="email"
              name="email"
              placeholder="you@college.edu"
              value={formData.email}
              onChange={handleChange}
              required
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label htmlFor="reg-password">Password</label>
            <input
              id="reg-password"
              type="password"
              name="password"
              placeholder="8+ chars, 1 letter & 1 number"
              value={formData.password}
              onChange={handleChange}
              required
              autoComplete="new-password"
            />
          </div>

          <button
            id="register-submit-btn"
            type="submit"
            className="btn btn-primary"
            disabled={loading}
          >
            {loading ? 'â³ Creating Accountâ€¦' : 'ðŸš€ Register'}
          </button>
        </form>

        <div className="auth-footer">
          Already have an account?{' '}
          <Link to="/">Sign In</Link>
        </div>
      </div>
    </div>
  );
}

export default Register;
