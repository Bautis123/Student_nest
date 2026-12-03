const express = require('express');
const router = express.Router();
const { register, login } = require('../controllers/auth');
const { limits } = require('../middleware/rateLimit');

router.post('/register', limits.register, register);
router.post('/login', limits.login, login);

module.exports = router;