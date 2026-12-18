import { gmail_v1, google } from "googleapis";
import { env, isEmailConfigured } from "../config/env";
import { AppError } from "../utils/errors";
import { PASSWORD_RESET_TOKEN_TTL_MINUTES } from "../utils/tokens";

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

export function buildPasswordResetUrl(token: string): string {
  return `${env.appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
}

interface EmailLayoutOptions {
  heading: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  footnote: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderEmailLayout({
  heading,
  body,
  ctaLabel,
  ctaUrl,
  footnote,
}: EmailLayoutOptions): string {
  const safeUrl = escapeHtml(ctaUrl);
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #0f172a;">${escapeHtml(heading)}</h2>
      <p style="color: #475569;">${escapeHtml(body)}</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${safeUrl}" style="background-color: #2563eb; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; font-weight: bold;">
          ${escapeHtml(ctaLabel)}
        </a>
      </div>
      <p style="color: #64748b; font-size: 14px;">Or copy this link into your browser:</p>
      <p style="color: #64748b; font-size: 14px; word-break: break-all;">${safeUrl}</p>
      <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">${escapeHtml(footnote)}</p>
      <p style="color: #94a3b8; font-size: 12px;">
        If you do not see this email in your inbox, please check your spam or junk folder.
      </p>
      <hr style="border: 1px solid #f1f5f9;" />
      <p style="color: #94a3b8; font-size: 12px;">
        If you did not request this email, you can safely ignore it.
      </p>
    </div>
  `;
}

interface TransactionalEmail {
  to: string;
  subject: string;
  html: string;
  devLog: string;
}

/**
 * Sends a transactional HTML email through the Gmail API.
 *
 * In development, when Gmail credentials are absent, the relevant link is
 * logged to the server console so flows can be tested without secrets.
 */
async function sendTransactionalEmail({
  to,
  subject,
  html,
  devLog,
}: TransactionalEmail): Promise<{ delivered: boolean }> {
  if (!isEmailConfigured()) {
    if (env.nodeEnv !== "production") {
      console.warn(`[Email] Gmail credentials are not configured. ${devLog}`);
      return { delivered: false };
    }

    throw new AppError("Email delivery is not configured.", 503);
  }

  const safeEmail = to.replace(/[\r\n]/g, "");
  const safeSubject = subject.replace(/[\r\n]/g, " ");
  const sender = env.gmailUser!;

  const rawEmail = [
    `From: PSX Simulator <${sender}>`,
    `To: ${safeEmail}`,
    `Subject: ${safeSubject}`,
    "Content-Type: text/html; charset=utf-8",
    "MIME-Version: 1.0",
    "",
    html,
  ].join("\r\n");
  // Gmail API expects a raw RFC 822 message, base64url-encoded.
  const encodedMessage = Buffer.from(rawEmail).toString("base64url");

  try {
    await getGmailClient().users.messages.send({
      userId: "me",
      requestBody: { raw: encodedMessage },
    });
    console.log(`[Email] "${safeSubject}" sent to ${safeEmail}`);
    return { delivered: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[Email] Gmail API send failed:", message);
    throw new AppError(
      "Could not send the email. Please try again shortly.",
      502
    );
  }
}

export async function sendVerificationEmail(
  email: string,
  token: string
): Promise<{ delivered: boolean }> {
  const verificationUrl = buildEmailVerificationUrl(token);

  return sendTransactionalEmail({
    to: email,
    subject: "Verify your PSX Simulator account",
    html: renderEmailLayout({
      heading: "Welcome to PSX Simulator",
      body: "Please verify your email address to activate your virtual trading account.",
      ctaLabel: "Verify Email",
      ctaUrl: verificationUrl,
      footnote: `This link expires in ${env.emailVerificationExpiry}. If it expires, request a new one from the login page.`,
    }),
    devLog: `Verification link for ${email}: ${verificationUrl}`,
  });
}

export async function sendPasswordResetEmail(
  email: string,
  token: string
): Promise<{ delivered: boolean }> {
  const resetUrl = buildPasswordResetUrl(token);

  return sendTransactionalEmail({
    to: email,
    subject: "Reset your PSX Simulator password",
    html: renderEmailLayout({
      heading: "Reset your password",
      body: "We received a request to reset the password for your PSX Simulator account. Open the link below to choose a new password.",
      ctaLabel: "Reset Password",
      ctaUrl: resetUrl,
      footnote: `This link expires in ${PASSWORD_RESET_TOKEN_TTL_MINUTES} minutes. If you did not request this, ignore this email — your current password will remain unchanged.`,
    }),
    devLog: `Password reset link for ${email}: ${resetUrl}`,
  });
}
