import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { asyncHandler } from "../utils/asyncHandler";
import { PASSWORD_MAX_LENGTH, passwordSchema } from "../utils/passwordPolicy";
import { verifyGoogleCredential } from "../services/googleAuthService";
import {
  getUserProfile,
  loginUser,
  loginWithGoogle,
  registerUser,
  requestPasswordReset,
  resendVerificationEmail,
  resetPassword,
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

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please provide a valid email address"),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Password reset token is required"),
  password: passwordSchema,
});

/** Auth responses contain tokens and personal data, so never cache them. */
function noStore(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("Cache-Control", "no-store");
  next();
}

const handleProfileUpdate = asyncHandler<AuthenticatedRequest>(
  async (req, res) => {
    const parsed = updateProfileSchema.parse(req.body);
    const updated = await updateUserProfile(req.user!.id, parsed);
    res.json(updated);
  }
);

export const authRouter = Router();

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: "auth",
  message: "Too many authentication attempts. Please wait a few minutes and try again.",
});

authRouter.use(noStore);

authRouter.post(
  "/register",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.parse(req.body);
    const result = await registerUser(parsed);
    res.status(201).json(result);
  })
);

authRouter.post(
  "/login",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const result = await loginUser(parsed);
    res.json(result);
  })
);

authRouter.post(
  "/google",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = googleLoginSchema.parse(req.body);
    const profile = await verifyGoogleCredential(parsed.credential);
    const result = await loginWithGoogle(profile);
    res.json(result);
  })
);

authRouter.get(
  "/verify-email",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = verifyEmailQuerySchema.parse(req.query);
    const result = await verifyEmailToken(parsed.token);
    res.json(result);
  })
);

authRouter.post(
  "/resend-verification",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = resendVerificationSchema.parse(req.body);
    const result = await resendVerificationEmail(parsed.email);
    res.json(result);
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const profile = await getUserProfile(req.user!.id);
    res.json(profile);
  })
);

authRouter.patch("/profile", requireAuth, handleProfileUpdate);

authRouter.post(
  "/forgot-password",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = forgotPasswordSchema.parse(req.body);
    const result = await requestPasswordReset(parsed.email);
    res.json(result);
  })
);

authRouter.post(
  "/reset-password",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = resetPasswordSchema.parse(req.body);
    const result = await resetPassword(parsed.token, parsed.password);
    res.json(result);
  })
);

export const userRouter = Router();

userRouter.use(noStore);
userRouter.patch("/profile", requireAuth, handleProfileUpdate);
