import { gmail_v1, google } from "googleapis";
import { env, isEmailConfigured } from "../config/env";
import { AppError } from "../utils/errors";

let gmailClient: gmail_v1.Gmail | null = null;

function getGmailClient(): gmail_v1.Gmail {
  if (!isEmailConfigured()) {
    throw new AppError("Email delivery is not configured.", 503);
  }

  if (!gmailClient) {
    const oAuth2Client = new google.auth.OAuth2(
      env.gmailClientId!,
      env.gmailClientSecret!,
      // Must match how the refresh token was generated. This project follows
      // the handoff flow, which used Google's OAuth Playground.
      "https://developers.google.com/oauthplayground"
    );

    oAuth2Client.setCredentials({
      refresh_token: env.gmailRefreshToken!,
    });

    gmailClient = google.gmail({ version: "v1", auth: oAuth2Client });
  }

  return gmailClient;
}

export function buildEmailVerificationUrl(token: string): string {
  return `${env.appBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;
}

/**
 * Sends the account-verification email through the Gmail API.
 *
 * In development, when Gmail credentials are absent, the link is logged to the
 * server console instead so the flow can still be tested without secrets.
 */
export async function sendVerificationEmail(
  email: string,
  token: string
): Promise<{ delivered: boolean }> {
  const verificationUrl = buildEmailVerificationUrl(token);

  if (!isEmailConfigured()) {
    if (env.nodeEnv !== "production") {
      console.warn(
        `[Email] Gmail credentials are not configured. Verification link for ${email}: ${verificationUrl}`
      );
      return { delivered: false };
    }

    throw new AppError("Email delivery is not configured.", 503);
  }

  const safeEmail = email.replace(/[\r\n]/g, "");
  const sender = env.gmailUser!;

  const emailContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #0f172a;">Welcome to PSX Simulator</h2>
      <p style="color: #475569;">
        Please verify your email address to activate your virtual trading account.
      </p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${verificationUrl}" style="background-color: #2563eb; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; font-weight: bold;">
          Verify Email
        </a>
      </div>
      <p style="color: #64748b; font-size: 14px;">Or copy this link into your browser:</p>
      <p style="color: #64748b; font-size: 14px; word-break: break-all;">${verificationUrl}</p>
      <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">
        This link expires in ${env.emailVerificationExpiry}. If it expires, request a new one from the login page.
      </p>
      <hr style="border: 1px solid #f1f5f9;" />
      <p style="color: #94a3b8; font-size: 12px;">
        If you did not create an account, you can safely ignore this email.
      </p>
    </div>
  `;

  const emailLines = [
    `From: PSX Simulator <${sender}>`,
    `To: ${safeEmail}`,
    "Subject: Verify your PSX Simulator account",
    "Content-Type: text/html; charset=utf-8",
    "MIME-Version: 1.0",
    "",
    emailContent,
  ];
  const rawEmail = emailLines.join("\r\n");
  // Gmail API expects a raw RFC 822 message, base64url-encoded.
  const encodedMessage = Buffer.from(rawEmail).toString("base64url");

  try {
    await getGmailClient().users.messages.send({
      userId: "me",
      requestBody: { raw: encodedMessage },
    });
    console.log(`[Email] Verification email sent to ${safeEmail}`);
    return { delivered: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[Email] Gmail API send failed:", message);
    throw new AppError(
      "Could not send the verification email. Please try again shortly.",
      502
    );
  }
}
