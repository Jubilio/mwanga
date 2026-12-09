const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const { db } = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  logger.error('CRITICAL ERROR: JWT_SECRET is not defined in environment variables!');
  process.exit(1);
}

const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Sessão em falta. Faça login.', code: 'AUTH_TOKEN_MISSING' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Sessão expirada. Por favor, faça login novamente.', code: 'AUTH_SESSION_EXPIRED' });
    }
    logger.warn(`Tentativa de uso de token inválido: ${error.message}`);
    return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.', code: 'AUTH_TOKEN_INVALID' });
  }

  const id = Number(decoded.id || decoded.userId || decoded.user_id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(401).json({ error: 'Sessão inválida. Faça login novamente.', code: 'AUTH_TOKEN_INVALID' });
  }

  let account;
  try {
    const result = await db.execute({ sql: 'SELECT household_id, role, session_version FROM users WHERE id = ?', args: [id] });
    account = result.rows[0];
  } catch (error) {
    logger.error({ err: error.message }, 'Falha ao verificar a sessão');
    return res.status(503).json({ error: 'Não foi possível verificar a sessão. Tente novamente.', code: 'AUTH_UNAVAILABLE' });
  }

  // Sessions issued before versioning start at zero and are revoked on the first password change.
  const sessionVersion = decoded.sessionVersion ?? 0;
  const householdId = Number(account?.household_id);
  const tokenHousehold = decoded.householdId ?? decoded.household_id;
  if (!account || sessionVersion !== account.session_version ||
      (tokenHousehold != null && Number(tokenHousehold) !== householdId)) {
    return res.status(401).json({ error: 'A sessão terminou. Faça login novamente.', code: 'AUTH_SESSION_REVOKED' });
  }
  if (!Number.isSafeInteger(householdId) || householdId < 1) {
    return res.status(403).json({ error: 'Acesso negado: utilizador não pertence a nenhum agregado familiar.', code: 'NO_HOUSEHOLD' });
  }
  req.user = { ...decoded, id, householdId, role: account.role || 'user', sessionVersion };
  next();
};

// O papel é lido da base de dados em cada pedido: o valor dentro do token
// dura 7 dias e continuaria válido depois de um admin ser despromovido.
const isAdmin = async (req, res, next) => {
  try {
    const result = req.user?.id
      ? await db.execute({ sql: 'SELECT role FROM users WHERE id = ?', args: [req.user.id] })
      : { rows: [] };
    if (result.rows[0]?.role === 'admin') {
      req.user.role = 'admin';
      return next();
    }
  } catch (error) {
    logger.error(`Falha ao verificar papel de admin para user ${req.user?.id}: ${error.message}`);
    return res.status(500).json({ error: 'Não foi possível verificar permissões.' });
  }
  logger.warn(`Tentativa de acesso administrativo não autorizada pelo utilizador: ${req.user?.id}`);
  return res.status(403).json({ error: 'Acesso negado: requer privilégios de administrador.', code: 'ADMIN_REQUIRED' });
};

module.exports = { authenticate, isAdmin, JWT_SECRET };
