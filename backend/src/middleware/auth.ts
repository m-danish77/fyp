import { UserRole } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
  CachedAuthUser,
  getCachedUser,
  setCachedUser,
} from "../lib/userCache";
import { AppError } from "../utils/errors";
import { verifyAccessToken } from "../utils/jwt";

export type AuthenticatedUser = CachedAuthUser;

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Extracts and validates the Bearer JWT token and loads the current active user.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Authentication token is required.", 401);
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new AppError("Authentication token is required.", 401);
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError("Invalid or expired authentication token.", 401);
    }

    let user = getCachedUser(payload.sub);

    if (!user) {
      user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      if (user) {
        setCachedUser(user);
      }
    }

    if (!user || !user.isActive) {
      throw new AppError("User account is inactive or no longer exists.", 401);
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Ensures the authenticated user has ADMIN privileges.
 */
export function requireAdmin(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  if (!req.user) {
    return next(new AppError("Authentication required.", 401));
  }
  if (req.user.role !== UserRole.ADMIN) {
    return next(new AppError("Administrator privileges required.", 403));
  }
  return next();
}
