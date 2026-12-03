const express = require('express');
const router = express.Router();
const { changePassword } = require('../controllers/account');
const { verifyToken } = require('../middleware/auth');

// PUT /api/account/password  { current_password, new_password }
router.put('/password', verifyToken, changePassword);

module.exports = router;
