import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { ensureDemoWorkspace } from '../scripts/seed.js';

function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      isDemo: Boolean(user.isDemo),
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function serializeUser(user) {
  return {
    id: user._id ? user._id.toString() : user.id,
    name: user.name,
    email: user.email,
    isDemo: Boolean(user.isDemo),
  };
}

export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      return next(AppError.conflict('An account with this email already exists', 'EMAIL_IN_USE'));
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      isDemo: false,
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return next(AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS'));
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      return next(AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS'));
    }

    const token = signToken(user);
    return res.json({
      token,
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function demoLogin(_req, res, next) {
  try {
    const demoUser = await ensureDemoWorkspace();
    const token = signToken(demoUser);
    return res.json({
      token,
      user: serializeUser(demoUser),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res) {
  return res.json({
    user: req.user,
  });
}
