import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import User from '../models/User';
import { getJwtSecret } from '../utils/security';
import {
  exchangeGmailAuthCode,
  getGmailAuthUrl,
} from '../services/gmailService';

const router = Router();

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const STATE_COOKIE_NAME = 'gmail_oauth_state';
const pendingStates = new Map<string, number>();

const gmailAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many Gmail OAuth requests. Please try again later.' },
});

const safeEqual = (a: string, b: string): boolean => {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
};

const pruneExpiredStates = (): void => {
  const now = Date.now();
  for (const [key, expiresAt] of pendingStates.entries()) {
    if (expiresAt <= now) {
      pendingStates.delete(key);
    }
  }
};

const getCookieValue = (req: Request, name: string): string | undefined => {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return undefined;

  for (const part of cookieHeader.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return undefined;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const isAuthorizedSetupOrAdmin = async (req: Request): Promise<boolean> => {
  // 1. Optional dedicated setup secret (header: x-setup-key or query: setup_key)
  const configuredSetupKey = process.env.GMAIL_OAUTH_SETUP_KEY?.trim();
  const providedSetupKey =
    (typeof req.headers['x-setup-key'] === 'string' && req.headers['x-setup-key'].trim()) ||
    (typeof req.query.setup_key === 'string' && req.query.setup_key.trim()) ||
    '';

  if (configuredSetupKey && providedSetupKey && safeEqual(providedSetupKey, configuredSetupKey)) {
    return true;
  }

  // 2. Existing Admin JWT (Authorization: Bearer <token> or query: token)
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const jwtToken = bearerToken || queryToken;

  if (!jwtToken) {
    return false;
  }

  try {
    const decoded = jwt.verify(jwtToken, getJwtSecret()) as { id?: string };
    if (!decoded?.id) return false;
    const user = await User.findById(decoded.id).select('role').lean();
    return user?.role === 'admin';
  } catch {
    return false;
  }
};

router.get('/google/gmail', gmailAuthLimiter, async (req: Request, res: Response) => {
  const authorized = await isAuthorizedSetupOrAdmin(req);
  if (!authorized) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Admin authentication or valid setup key is required to initiate Gmail OAuth.',
    });
    return;
  }

  try {
    pruneExpiredStates();
    const state = crypto.randomBytes(32).toString('hex');
    pendingStates.set(state, Date.now() + STATE_TTL_MS);

    res.cookie(STATE_COOKIE_NAME, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: STATE_TTL_MS,
      path: '/auth/google/gmail/callback',
    });

    const authUrl = getGmailAuthUrl(state);
    res.redirect(authUrl);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Unable to initiate Gmail OAuth flow.',
    });
  }
});

router.get('/google/gmail/callback', gmailAuthLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
  const cookieState = getCookieValue(req, STATE_COOKIE_NAME) || '';

  res.clearCookie(STATE_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/auth/google/gmail/callback',
  });

  pruneExpiredStates();
  const expiresAt = state ? pendingStates.get(state) : undefined;
  if (state) {
    pendingStates.delete(state);
  }

  if (!state || !expiresAt || expiresAt <= Date.now() || !cookieState || !safeEqual(state, cookieState)) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Invalid or expired Gmail OAuth state.',
    });
    return;
  }

  if (oauthError) {
    res.status(400).json({
      success: false,
      message: `Google OAuth authorization declined: ${oauthError}`,
    });
    return;
  }

  if (!code) {
    res.status(400).json({
      success: false,
      message: 'Missing authorization code from Google.',
    });
    return;
  }

  try {
    const { refreshToken } = await exchangeGmailAuthCode(code);

    if (!refreshToken) {
      res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Gmail OAuth Setup</title></head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;">
  <h2>Gmail Authorization Completed</h2>
  <p>Authorization succeeded, but Google did not return a new refresh token.</p>
  <p>If you previously authorized this app, revoke access for Quick Solutions in your Google Account security settings and run this authorization again.</p>
</body>
</html>`);
      return;
    }

    res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Gmail OAuth Setup</title></head>
<body style="font-family:system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 16px;">
  <h2>Gmail Sender Authorized</h2>
  <p>Copy the refresh token below into your server's <code>GMAIL_REFRESH_TOKEN</code> environment variable and close this tab:</p>
  <pre style="background:#f1f5f9;padding:12px;border-radius:6px;overflow-x:auto;word-break:break-all;">${escapeHtml(refreshToken)}</pre>
  <p style="color:#64748b;font-size:13px;">This token is not stored in logs or returned to storefront users.</p>
</body>
</html>`);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to exchange Gmail authorization code.',
    });
  }
});

export default router;
