const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { loginGuard } = require('../middleware/rateLimit');

// Shared with the sign-up form in the web app (minLength 8).
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128; // bcrypt only uses the first 72 bytes anyway
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Register landlord
const register = async (req, res) => {
  try {
    const { full_name, phone, email, password } = req.body || {};

    if (!full_name || !phone || !password) {
      return res.status(400).json({ message: 'Full name, phone, and password are required' });
    }
    if (typeof full_name !== 'string' || full_name.trim().length < 2 || full_name.length > 160) {
      return res.status(400).json({ message: 'Enter your full name' });
    }
    if (typeof phone !== 'string' || phone.length > 40 || !/\d{9,}/.test(phone.replace(/\D/g, ''))) {
      return res.status(400).json({ message: 'Enter a valid phone number' });
    }
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ message: `Use a password of ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters` });
    }
    if (email && (typeof email !== 'string' || email.length > 160 || !EMAIL_PATTERN.test(email))) {
      return res.status(400).json({ message: 'Enter a valid email address, or leave it blank' });
    }

    // Check if phone already exists
    const existing = await pool.query(
      'SELECT id FROM users WHERE phone = $1', [phone]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json({ message: 'Phone number already registered' });
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, 10);

    // Insert user
    const result = await pool.query(
      `INSERT INTO users (full_name, phone, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'landlord')
       RETURNING id, full_name, phone, email, role, is_approved`,
      [full_name, phone, email, password_hash]
    );

    const user = result.rows[0];

    res.status(201).json({
      message: 'Registration successful. Await admin approval.',
      user
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

// Login
const login = async (req, res) => {
  try {
    const { phone, password } = req.body || {};

    if (!phone || !password) {
      return res.status(400).json({ message: 'Phone and password are required' });
    }

    // Too many wrong passwords for this account recently: refuse before checking.
    const locked = loginGuard.lockedMinutes(phone);
    if (locked > 0) {
      return res.status(429).json({ message: `Too many wrong passwords. Try again in ${locked} minute${locked === 1 ? '' : 's'}.` });
    }

    const result = await pool.query(
      'SELECT * FROM users WHERE phone = $1', [phone]
    );

    if (result.rows.length === 0) {
      loginGuard.recordFailure(phone);
      return res.status(400).json({ message: 'Invalid phone or password' });
    }

    const user = result.rows[0];

    // Check password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      loginGuard.recordFailure(phone);
      return res.status(400).json({ message: 'Invalid phone or password' });
    }
    loginGuard.recordSuccess(phone);

    // Check approval
    if (!user.is_approved) {
      return res.status(403).json({ message: 'Account pending admin approval' });
    }

    const accessLevel = user.role === 'admin'
      ? (user.access_level || 'manager')
      : null;

    // Generate token
    const token = jwt.sign(
      { id: user.id, role: user.role, access_level: accessLevel },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        phone: user.phone,
        email: user.email,
        role: user.role,
        access_level: accessLevel
      }
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { register, login };
