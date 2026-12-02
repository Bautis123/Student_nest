const jwt = require('jsonwebtoken');
const pool = require('../config/db');

/**
 * Authenticate a request from its Bearer token, then load the account again.
 *
 * The token only proves who signed in. Role, owner/manager access and approval
 * are read from the database on every request, so a deleted, suspended or
 * demoted account loses access immediately instead of when its 7-day token
 * expires.
 */
const verifyToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>

  if (!token) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  try {
    const result = await pool.query(
      'SELECT id, role, access_level, is_approved FROM users WHERE id = $1',
      [decoded.id]
    );
    const account = result.rows[0];
    if (!account || !account.is_approved) {
      // Same 401 as an expired token: the app signs the user out.
      return res.status(401).json({ message: 'Your session has ended. Please sign in again.' });
    }
    req.user = {
      id: account.id,
      role: account.role,
      access_level: account.role === 'admin' ? (account.access_level || 'manager') : null,
    };
    next();
  } catch (err) {
    console.error('Could not load account for token:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
};

const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access only' });
  }
  next();
};

const isOwnerAdmin = (req, res, next) => {
  if (req.user.role !== 'admin' || req.user.access_level !== 'owner') {
    return res.status(403).json({ message: 'Owner admin access only' });
  }
  next();
};

const isLandlord = (req, res, next) => {
  if (req.user.role !== 'landlord') {
    return res.status(403).json({ message: 'Landlord access only' });
  }
  next();
};

module.exports = { verifyToken, isAdmin, isOwnerAdmin, isLandlord };
