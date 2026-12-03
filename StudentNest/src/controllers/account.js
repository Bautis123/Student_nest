const bcrypt = require('bcryptjs');
const pool = require('../config/db');

// Signed-in users (landlords, and admins too) changing their own password,
// e.g. replacing a temporary password an admin gave them.
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

const changePassword = async (req, res) => {
  const { current_password: current, new_password: next } = req.body || {};

  if (typeof current !== 'string' || !current) {
    return res.status(400).json({ message: 'Enter your current password' });
  }
  if (typeof next !== 'string' || next.length < MIN_PASSWORD_LENGTH || next.length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `Your new password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters` });
  }
  if (next === current) {
    return res.status(400).json({ message: 'Choose a new password that is different from your current one' });
  }

  try {
    const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Your session has ended. Please sign in again.' });
    }
    const matches = await bcrypt.compare(current, result.rows[0].password_hash);
    if (!matches) {
      return res.status(400).json({ message: 'Your current password is incorrect' });
    }
    const hash = await bcrypt.hash(next, 10);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
    res.json({ message: 'Password changed' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { changePassword, MIN_PASSWORD_LENGTH };
