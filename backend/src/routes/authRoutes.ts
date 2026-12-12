import { NextFunction, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { PASSWORD_MAX_LENGTH, passwordSchema } from "../utils/passwordPolicy";
import { verifyGoogleCredential } from "../services/googleAuthService";
import {
  confirmPasswordChange,
  getUserProfile,
  loginUser,
  loginWithGoogle,
  registerUser,
  requestPasswordChange,
  resendVerificationEmail,
  updateUserProfile,
  verifyEmailToken,
} from "../services/authService";

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  email: z.string().trim().email("Please provide a valid email address"),
  password: passwordSchema,
});

const loginSchema = z.object({
  email: z.string().trim().email("Please provide a valid email address"),
  // Sign-in must accept any existing password. Enforcing the current strength
  // policy here would lock out accounts if the policy is tightened later.
  password: z
    .string()
    .min(1, "Password is required")
    .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`),
});

const googleLoginSchema = z.object({
  credential: z.string().min(1, "Google credential is required"),
});

const resendVerificationSchema = z.object({
  email: z.string().trim().email("Please provide a valid email address"),
});

const verifyEmailQuerySchema = z.object({
  token: z.string().trim().min(1, "Verification token is required"),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
});

const passwordChangeRequestSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});

const passwordChangeConfirmSchema = z.object({
  token: z.string().trim().min(1, "Password change token is required"),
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
  "/verify-email",
  authRateLimit,
  async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = verifyEmailQuerySchema.parse(req.query);
      const result = await verifyEmailToken(parsed.token);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

authRouter.post(
  "/resend-verification",
  authRateLimit,
  async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = resendVerificationSchema.parse(req.body);
      const result = await resendVerificationEmail(parsed.email);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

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
  "/change-password/request",
  authRateLimit,
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = passwordChangeRequestSchema.parse(req.body);
      const result = await requestPasswordChange(
        req.user!.id,
        parsed.currentPassword,
        parsed.newPassword
      );
      // The password is only changed after the emailed link is confirmed.
      res.status(202).json(result);
    } catch (error) {
      next(error);
    }
  }
);

authRouter.post(
  "/change-password/confirm",
  authRateLimit,
  async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = passwordChangeConfirmSchema.parse(req.body);
      const result = await confirmPasswordChange(parsed.token);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

export const userRouter = Router();
userRouter.patch("/profile", requireAuth, handleProfileUpdate);
