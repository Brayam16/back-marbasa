const express = require('express');
const { register, login } = require('../controllers/authController');

const router = express.Router();

function handle(handler) {
  return (req, res, next) => handler(req, res).catch(next);
}

router.post('/register', handle(register));
router.post('/login', handle(login));

module.exports = router;
