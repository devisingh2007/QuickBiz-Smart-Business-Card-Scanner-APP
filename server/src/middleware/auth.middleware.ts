import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/user.model';

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  const authPresent = !!(authHeader && authHeader.startsWith('Bearer '));
  console.log(`[AUTH] Request received: ${req.method} ${req.path}`);

  if (!authPresent) {
    res.status(401).json({
      success: false,
      message: 'Access denied. No token provided.',
    });
    return;
  }

  const token = authHeader!.split(' ')[1];

  try {
    const secret = process.env.JWT_SECRET as string;
    const decoded = jwt.verify(token, secret) as { userId: string; tokenVersion?: number };
    const user = await User.findById(decoded.userId).select('tokenVersion').lean();

    if (!user || (user.tokenVersion ?? 0) !== (decoded.tokenVersion ?? 0)) {
      res.status(401).json({
        success: false,
        message: 'Session expired. Please sign in again.',
      });
      return;
    }

    req.userId = decoded.userId;
    console.log('[AUTH] Token verified: true');
    next();
  } catch {
    console.log('[AUTH] Token verified: false (invalid or expired)');
    res.status(401).json({
      success: false,
      message: 'Invalid token.',
    });
  }
};