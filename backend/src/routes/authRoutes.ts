import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { passwordSchema } from "../utils/passwordPolicy";
import { verifyGoogleCredential } from "../services/googleAuthService";
import {
  changeUserPassword,
  getUserProfile,
  loginUser,
  loginWithGoogle,
  registerUser,
  updateUserProfile,
} from "../services/authService";

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  email: z.string().trim().email("Please provide a valid email address"),
  password: passwordSchema,
  phone: z.string().trim().max(30).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email("Please provide a valid email address"),
  password: passwordSchema,
});

const googleLoginSchema = z.object({
  credential: z.string().min(1, "Google credential is required"),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  phone: z.string().trim().max(30).nullable().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
});

export const authRouter = Router();

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: "auth",
  message: "Too many authentication attempts. Please wait a few minutes and try again.",
});

authRouter.post("/register", authRateLimit, async (req, res: Response, next: NextFunction) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const result = await registerUser(parsed);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

authRouter.post("/login", authRateLimit, async (req, res: Response, next: NextFunction) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const result = await loginUser(parsed);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

authRouter.post("/google", authRateLimit, async (req, res: Response, next: NextFunction) => {
  try {
    const parsed = googleLoginSchema.parse(req.body);
    const profile = await verifyGoogleCredential(parsed.credential);
    const result = await loginWithGoogle(profile);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

authRouter.get(
  "/me",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const profile = await getUserProfile(req.user!.id);
      res.json(profile);
    } catch (error) {
      next(error);
    }
  }
);

async function handleProfileUpdate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const updated = await updateUserProfile(req.user!.id, parsed);
    res.json(updated);
  } catch (error) {
    next(error);
  }
}

authRouter.patch("/profile", requireAuth, handleProfileUpdate);

authRouter.post(
  "/change-password",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = changePasswordSchema.parse(req.body);
      await changeUserPassword(
        req.user!.id,
        parsed.currentPassword,
        parsed.newPassword
      );
      res.json({ message: "Password updated successfully." });
    } catch (error) {
      next(error);
    }
  }
);

export const userRouter = Router();
userRouter.patch("/profile", requireAuth, handleProfileUpdate);
