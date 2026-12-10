import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env";
import { AppError } from "../utils/errors";

export interface GoogleProfile {
  googleId: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
}

let googleClient: OAuth2Client | null = null;

/**
 * Verifies a Google Identity Services ID token against our configured client
 * ID. The token signature, issuer, expiry, and audience are all checked by
 * google-auth-library.
 */
export async function verifyGoogleCredential(
  credential: string
): Promise<GoogleProfile> {
  if (!env.googleClientId) {
    throw new AppError(
      "Google sign-in is not configured on this server. Set GOOGLE_CLIENT_ID and restart the backend.",
      503
    );
  }

  try {
    googleClient ??= new OAuth2Client(env.googleClientId);
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: env.googleClientId,
    });
    const payload = ticket.getPayload();

    if (!payload?.sub || !payload.email) {
      throw new AppError(
        "Google did not return an email address for this account.",
        400
      );
    }

    return {
      googleId: payload.sub,
      email: payload.email,
      fullName:
        payload.name?.trim() ||
        payload.email.split("@")[0] ||
        "Google User",
      emailVerified: payload.email_verified === true,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      "Google sign-in could not be verified. Please try again.",
      401
    );
  }
}
