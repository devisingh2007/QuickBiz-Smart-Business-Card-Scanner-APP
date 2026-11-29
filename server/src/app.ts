import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import authRoutes from './routes/auth.routes';
import contactRoutes from './routes/contact.routes';

// Fail fast if critical environment variables are missing
if (!process.env.JWT_SECRET) {
  console.error('FATAL ERROR: JWT_SECRET environment variable is not defined.');
  process.exit(1);
}

const app = express();

// Trust first reverse-proxy hop (e.g., Render/Nginx) for accurate rate-limit IP detection
app.set('trust proxy', 1);

// 1. Security Headers via Helmet
app.use(helmet());

// 2. Controlled CORS configuration
const corsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // In development mode, allow localhost and undefined origins (like mobile apps)
    if (process.env.NODE_ENV !== 'production') {
      callback(null, true);
      return;
    }

    const allowedOrigins = process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
      : [];

    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
};
app.use(cors(corsOptions));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// 3. Rate Limiting for Authentication Routes (Registration + Login)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Limit each IP to 20 auth requests per windowMs
  skip: (req: Request) => req.path === '/profile-card',
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again after 15 minutes.',
  },
  standardHeaders: true, // Return rate limit info in standard headers
  legacyHeaders: false, // Disable legacy X-RateLimit headers
});

// 4. Rate Limiting for Contact Routes
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 contact requests per windowMs
  message: {
    success: false,
    message: 'Too many contact operations. Please try again after 15 minutes.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Basic health check route
app.get('/', (req: Request, res: Response) => {
  res.json({ message: 'Welcome to the QuickBiz API Server', status: 'OK' });
});

// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/contacts', contactLimiter, contactRoutes);

interface HttpError extends Error {
  statusCode?: number;
  status?: number;
}

// Global error handling middleware
app.use((err: HttpError, req: Request, res: Response, _next: NextFunction) => {
  const isProduction = process.env.NODE_ENV === 'production';
  const statusCode = err.statusCode || err.status || 500;
  const errorName = err.name || (statusCode >= 500 ? 'InternalServerError' : 'RequestError');

  if (!isProduction) {
    console.error(err.stack || err.message);
  } else {
    console.error(`[ERROR] ${req.method} ${req.path} (${statusCode}): ${err.message}`);
  }

  res.status(statusCode).json({
    success: false,
    error: errorName,
    message: isProduction && statusCode >= 500 ? 'Internal Server Error' : err.message || 'Internal Server Error',
    ...(!isProduction && err.stack ? { stack: err.stack } : {}),
  });
});

export default app;