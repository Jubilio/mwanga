const express = require('express');
const cors = require('cors');
const { corsOptions } = require('./config/cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const hpp = require('hpp');
const compression = require('compression');
const xss = require('xss');
const errorHandler = require('./middleware/error.middleware');
const authRoutes = require('./routes/auth.routes');
const financeRoutes = require('./routes/finance.routes');
const smsRoutes = require('./routes/smsRoutes');
const creditRoutes = require('./routes/credit.routes');
const kycRoutes = require('./routes/kyc.routes');
const adminRoutes = require('./routes/admin.routes');
const notificationRoutes = require('./routes/notification.routes');
const inviteRoutes = require('./routes/invite.routes');
const webauthnRoutes = require('./routes/webauthn.routes');
const feedbackRoutes = require('./routes/feedback.routes');
const whatsappRoutes = require('./routes/whatsapp.routes');
const paymentsRoutes = require('./routes/payments.routes');
const paymentController = require('./controllers/payment.controller');
const { getNotificationReadValue } = require('./services/notificationRead.service');
const { initFeedbackTable } = require('./services/feedback.service');
const { initHouseholdExtras } = require('./services/household.service');
const { initWhatsAppSchema } = require('./services/whatsappMigration.service');
const { initPaymentsTable } = require('./services/payment.service');
const { initEmailCampaignSchema } = require('./services/emailCampaign.service');
const { initSecureFilesSchema } = require('./services/secureFiles.service');
const { initCreditSchema } = require('./services/credit.service');
const { initIdempotencySchema } = require('./middleware/idempotency.middleware');
const { initBinthQuotaSchema } = require('./services/binthQuota');
const { initAiTelemetrySchema } = require('./services/aiTelemetry');
const { initAiBudgetSchema } = require('./services/aiBudget');
const { initAdvisorSchema } = require('./services/advisor/advisor.service');
const logger = require('./utils/logger');
const { requestLog } = require('./middleware/requestLog.middleware');
const { initPerformanceIndexes } = require('./config/indexes');

const app = express();

// Initialize tables
initFeedbackTable();
initHouseholdExtras();
initWhatsAppSchema();
initPaymentsTable();
initEmailCampaignSchema();
initSecureFilesSchema();
initCreditSchema();
initIdempotencySchema();
initBinthQuotaSchema();
initAiTelemetrySchema();
initAiBudgetSchema();
initAdvisorSchema();
initPerformanceIndexes();

app.set('trust proxy', 1);

// Request id + one log line per request (path only: the query string can carry
// secrets such as webhook ?token= or OAuth ?code=).
app.use(requestLog);

// 1. Security Middlewares
app.use(helmet({
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      "img-src": ["'self'", "data:", "blob:", "http://localhost:3001", "https://mwanga-opal.vercel.app", "https://mwangafin.netlify.app", "https://ui-avatars.com"],
      "script-src": ["'self'", "https://accounts.google.com", "https://mwanga-opal.vercel.app", "https://mwangafin.netlify.app"],
      "frame-src": ["'self'", "https://accounts.google.com"],
      "connect-src": ["'self'", "https://accounts.google.com", "https://mwanga-opal.vercel.app", "https://mwangafin.netlify.app", "https://topical-jaguar-71639.upstash.io"],
    },
  },
}));

// 2. CORS
app.use(cors(corsOptions));

// 3. Compression
app.use(compression());

// 4. Rate Limiting
// Mobile operators in Mozambique put many customers behind one public IP (CGNAT).
// A limit per IP would block a whole neighbourhood once a few people open the app,
// so signed-in requests are counted per user. Requests without a valid session
// are counted per IP, and a much higher ceiling per IP still stops floods.
const { rateLimitKey } = require('./utils/rateLimitKey');

function tooManyRequests(message) {
  return (req, res) => {
    res.status(429).json({ status: 'error', code: 'RATE_LIMITED', error: message, message });
  };
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitKey,
  handler: tooManyRequests('Demasiados pedidos. Por favor, tente novamente em 15 minutos.'),
});
const ipCeiling = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10000,
  standardHeaders: false,
  legacyHeaders: false,
  handler: tooManyRequests('Demasiados pedidos a partir desta rede. Tente novamente em 15 minutos.'),
});
app.use('/api', ipCeiling);
app.use('/api', limiter);

const authLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequests('Demasiadas tentativas de login. Tente novamente em uma hora.'),
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/account', authLimiter);
app.use('/api/auth/password', authLimiter);
app.use('/api/auth/webauthn/verify-authentication', authLimiter);

// Recuperação de password: cada pedido envia um email, por isso o limite é baixo.
const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequests('Demasiados pedidos de recuperação de senha. Tente novamente daqui a uma hora.'),
});
app.use('/api/auth/forgot-password', passwordResetLimiter);
app.use('/api/auth/reset-password', passwordResetLimiter);

// 5. Body Parsing & Sanitization
// 1MB é mais que suficiente para uma API financeira e reduz o risco de DoS por payload.
// Webhook da PaySuite: precisa do corpo cru para validar a assinatura, por isso vem antes do express.json.
app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '100kb' }), paymentController.webhook);

app.use(express.json({ limit: '1mb' }));
// O corpo original fica guardado para validar a assinatura dos webhooks (Twilio),
// porque a sanitização abaixo altera os valores.
app.use(express.urlencoded({
  limit: '1mb',
  extended: true,
  verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); }
}));
app.use(hpp());

// Sanitização recursiva com a biblioteca xss (já instalada).
// A versão anterior só cobria strings no root do body — esta cobre objetos nested.
function sanitizeDeep(value) {
  if (typeof value === 'string') return xss(value);
  if (Array.isArray(value)) return value.map(sanitizeDeep);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, sanitizeDeep(v)])
    );
  }
  return value;
}

app.use((req, res, next) => {
  if (req.body) req.body = sanitizeDeep(req.body);
  next();
});

// 6. Ficheiros enviados (KYC, crédito, feedback) só passam pela rota autenticada /api/files.

// 7. Request logging is registered first (see top), so rate-limited requests are logged too.

// 8. Health Check
app.get('/api/health', async (req, res) => {
  try {
    const { db } = require('./config/db');
    await db.execute({ sql: 'SELECT 1', args: [] });
    res.json({
      status: 'healthy',
      branding: 'Mwanga ✦',
      timestamp: new Date()
    });
  } catch (error) {
    logger.error(`Health check failed: ${error.message}`);
    res.status(503).json({ status: 'unhealthy' });
  }
});

// 9. Routes registration
app.use('/api/feedback', feedbackRoutes);
app.use('/api/auth/webauthn', webauthnRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/sms', smsRoutes);
app.use('/api/files', require('./routes/files.routes'));
app.use('/api/credit', creditRoutes);
app.use('/api/kyc', kycRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/email', require('./routes/email.routes'));
app.use('/api/notifications', notificationRoutes);
app.use('/api/households', inviteRoutes);
app.use('/api/behavior', require('./routes/behavior.routes'));
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/payments', paymentsRoutes);

// Public: OpenRouter sends the browser back here; the one-time state is the credential.
app.get('/api/ai-connect/openrouter/callback', require('./controllers/aiSettings.controller').callbackOpenRouter);

app.use('/api', financeRoutes);

app.get('/', (req, res) => {
  res.send('Mwanga ✦ Backend API is running.');
});

// 10. Metrics (Admin only)
const { authenticate, isAdmin } = require('./middleware/auth.middleware');
app.get('/api/metrics', authenticate, isAdmin, async (req, res) => {
  try {
    const { db } = require('./config/db');
    const unreadValue = await getNotificationReadValue(false);
    const stats = await db.execute({
      sql: `SELECT 
        (SELECT COUNT(*) FROM transactions) as total_transactions,
        (SELECT COUNT(*) FROM users) as total_users,
        (SELECT COUNT(*) FROM households) as total_households,
        (SELECT COUNT(*) FROM notifications WHERE read = ?) as unread_notifications`,
      args: [unreadValue]
    });
    res.json({
      timestamp: new Date(),
      database: stats.rows[0],
      memory: process.memoryUsage(),
      uptime: process.uptime()
    });
  } catch (error) {
    logger.error('Metrics collection failed:', error.message);
    res.status(500).json({ error: 'Failed to collect metrics' });
  }
});

// 11. Error Handling
app.use(errorHandler);

module.exports = app;
