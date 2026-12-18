import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import morgan from 'morgan';
import path from 'path';
import rateLimit from 'express-rate-limit';

import { connectDB } from './config/db';
import apiRoutes from './routes/api';
import gmailAuthRoutes from './routes/gmailAuthRoutes';
import { errorMiddleware } from './middleware/errorMiddleware';
import { seedDatabase, syncCategoryHierarchy } from './utils/seeder';
import { startAbandonedCartJob } from './jobs/abandonedCartJob';

import { xssSanitizeMiddleware } from './utils/security';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Render runs behind a reverse proxy; required for accurate client IP rate limiting
app.set('trust proxy', 1);

// ── Security Headers & Protection ─────────────────────────────────────────────
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://checkout.razorpay.com',
          'https://accounts.google.com',
          'https://apis.google.com',
        ],
        frameSrc: [
          "'self'",
          'https://api.razorpay.com',
          'https://checkout.razorpay.com',
          'https://accounts.google.com',
        ],
        connectSrc: [
          "'self'",
          'https://api.razorpay.com',
          'https://checkout.razorpay.com',
          'https://accounts.google.com',
          'https://www.googleapis.com',
          'https://api.cloudinary.com',
        ],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https:',
          'https://res.cloudinary.com',
          'https://images.unsplash.com',
          'https://*.googleusercontent.com',
        ],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// Custom security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.removeHeader('X-Powered-By');
  next();
});

// NoSQL Injection sanitizer
app.use(mongoSanitize());

// ── CORS ──────────────────────────────────────────────────────────────────────
const normalizeOrigin = (origin: string): string => origin.trim().replace(/\/+$/, '');
const configuredOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:3000')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);
const extraOrigins = [process.env.FRONTEND_URL, process.env.CLIENT_URL]
  .filter((value): value is string => Boolean(value && value.trim()))
  .map(normalizeOrigin);
const allowedOrigins = Array.from(new Set([...configuredOrigins, ...extraOrigins]));

app.use(
  cors({
    origin: (origin, callback) => {
      const normalized = origin ? normalizeOrigin(origin) : '';
      if (!origin || allowedOrigins.includes(normalized) || process.env.NODE_ENV === 'development') {
        callback(null, true);
      } else {
        callback(new Error(`CORS: Origin ${origin} not allowed.`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  })
);

// ── General API Rate Limiter ──────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again later.' },
});
app.use('/api', globalLimiter);

// ── Logging ───────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// ── Body Parsing & Input Sanitization ─────────────────────────────────────────
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(xssSanitizeMiddleware);

// ── Static Files ──────────────────────────────────────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// ── Healthcheck ───────────────────────────────────────────────────────────────
app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'Quick Solutions Backend API',
    version: '2.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ── OAuth & API Routes ────────────────────────────────────────────────────────
app.use('/auth', gmailAuthRoutes);
app.use('/api', apiRoutes);

// ── 404 Handler ───────────────────────────────────────────────────────────────
app.use((req: Request, res: Response) => {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.originalUrl} not found.` });
});

// ── Global Error Middleware ───────────────────────────────────────────────────
app.use(errorMiddleware);

// ── Start Server ──────────────────────────────────────────────────────────────
const startServer = async () => {
  await connectDB(); // Fail fast if DB unreachable
  await seedDatabase();
  await syncCategoryHierarchy();

  app.listen(PORT, () => {
    console.log(`\n🚀 Quick Solutions API v2.0`);
    console.log(`   URL:  http://localhost:${PORT}`);
    console.log(`   Mode: ${process.env.NODE_ENV || 'development'}\n`);
  });

  // Start background jobs
  startAbandonedCartJob();
};

startServer();
