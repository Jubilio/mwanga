const express = require('express');
const { register, login, refresh, getMe, updateProfile, changePassword, googleLogin, googleAccessTokenLogin, forgotPassword, resetPassword } = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleLogin);
router.post('/google-access-token', googleAccessTokenLogin);
router.get('/me', authenticate, getMe);
router.post('/refresh', authenticate, refresh);
router.put('/profile', authenticate, updateProfile);
router.put('/password', authenticate, changePassword);
// Apagar conta e dados pessoais (Google Play + protecção de dados).
router.delete('/account', authenticate, require('../controllers/accountDeletion.controller').deleteMyAccount);
router.get('/account/export', authenticate, require('../controllers/accountDeletion.controller').exportMyData);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

module.exports = router;
