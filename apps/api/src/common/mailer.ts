import nodemailer from 'nodemailer';
import { env } from '../config/env';
import logger from './logger';

  const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  // Mailpit needs no login. Gmail needs SMTP_USER and SMTP_PASS.
  auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

interface MailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/**
 * Sends an email. Errors are logged but never re-thrown — a mail failure
 * must never cause the calling request to fail.
 */
async function sendMail(options: MailOptions): Promise<void> {
  try {
    await transport.sendMail({
      from: env.SMTP_FROM,
      ...options,
    });
  } catch (err) {
    logger.error({ err, to: options.to, subject: options.subject }, 'Failed to send email');
  }
}

/**
 * Sends an email verification link to a newly registered user.
 *
 * @param to       Recipient email address
 * @param token    The raw (unhashed) verification token to embed in the URL
 * @param frontendUrl  Base URL of the frontend (used to build the verify link)
 */
export async function sendVerificationEmail(
  to: string,
  token: string,
  frontendUrl: string,
): Promise<void> {
  const link = `${frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;

  await sendMail({
    to,
    subject: 'Verify your email address',
    text: `Please verify your email address by visiting the following link:\n\n${link}\n\nThis link expires in 24 hours.`,
    html: `
      <p>Welcome! Please verify your email address by clicking the link below.</p>
      <p><a href="${link}">Verify my email</a></p>
      <p>This link expires in <strong>24 hours</strong>.</p>
      <p>If you did not create an account, you can ignore this email.</p>
    `,
  });
}

/**
 * Sends a password-reset link to a user who requested one.
 *
 * @param to       Recipient email address
 * @param token    The raw (unhashed) password-reset token to embed in the URL
 * @param frontendUrl  Base URL of the frontend (used to build the reset link)
 */
export async function sendPasswordResetEmail(
  to: string,
  token: string,
  frontendUrl: string,
): Promise<void> {
  const link = `${frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

  await sendMail({
    to,
    subject: 'Reset your password',
    text: `You requested a password reset. Visit the following link to set a new password:\n\n${link}\n\nThis link expires in 1 hour. If you did not request a reset, you can ignore this email.`,
    html: `
      <p>You requested a password reset. Click the link below to set a new password.</p>
      <p><a href="${link}">Reset my password</a></p>
      <p>This link expires in <strong>1 hour</strong>.</p>
      <p>If you did not request a password reset, you can safely ignore this email.</p>
    `,
  });
}
export async function sendNotificationEmail(
  to: string,
  message: string,
  link: string | null,
): Promise<void> {
  const url = `${env.FRONTEND_URL}${link ?? '/notifications'}`;
  const safe = message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  await sendMail({
    to,
    subject: 'College Portal notification',
    text: `${message}\n\n${url}`,
    html: `<p>${safe}</p><p><a href="${url}">Open in the portal</a></p>`,
  });
}