import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { DatabaseState } from './store.js';

const MINUTE = 60_000;
const CODE_TTL = 15 * MINUTE;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function resetCodeHash(input: unknown): string | undefined {
  const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
  if (!/^[A-F0-9]{32}$/.test(code)) return undefined;
  return createHash('sha256').update(code).digest('hex');
}

export function reservePasswordReset(
  state: DatabaseState,
  userId: string,
  requesterIp: string,
  secret: string,
): { code: string; tokenHash: string } | undefined {
  const now = Date.now();
  const requester = createHmac('sha256', secret).update(requesterIp).digest('hex');
  const deliveries = (state.resetDeliveries ?? []).filter((entry) => entry.sentAt > now - DAY);
  if (deliveries.length >= 60 ||
      deliveries.filter((entry) => entry.requester === requester && entry.sentAt > now - HOUR).length >= 5 ||
      state.resetTokens.some((token) => token.userId === userId && token.expiresAt > now)) {
    return undefined;
  }
  const code = randomBytes(16).toString('hex').toUpperCase();
  const tokenHash = resetCodeHash(code)!;
  state.resetDeliveries = [...deliveries, { requester, sentAt: now }];
  state.resetTokens = state.resetTokens.filter((token) => token.expiresAt > now && token.userId !== userId);
  state.resetTokens.push({ tokenHash, userId, expiresAt: now + CODE_TTL });
  return { code, tokenHash };
}

interface ResetEmail {
  code: string;
  tokenHash: string;
}

const subject = 'Your DAB UP password reset code';

function resetMessage(code: string): string {
  return `Your DAB UP password reset code is ${code}.

Enter this code on the DAB UP password reset screen within 15 minutes. If you did not request a password reset, you can ignore this email.`;
}

async function sendEmail(url: string, headers: Record<string, string>, body: object): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('Reset email provider declined the message.');
}

export function getResetMailer() {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendFrom = process.env.DABUP_RESET_EMAIL_FROM?.trim();
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const brevoFrom = process.env.DABUP_BREVO_SENDER_EMAIL?.trim();

  if (resendKey && resendFrom) {
    return {
      apiKey: resendKey,
      send(recipient: string, reset: ResetEmail) {
        return sendEmail('https://api.resend.com/emails', {
          Authorization: `Bearer ${resendKey}`,
          'Idempotency-Key': `dabup/reset/${reset.tokenHash}`,
        }, {
          from: resendFrom,
          to: [recipient],
          subject,
          text: resetMessage(reset.code),
        });
      },
    };
  }

  if (brevoKey && brevoFrom) {
    return {
      apiKey: brevoKey,
      send(recipient: string, reset: ResetEmail) {
        return sendEmail('https://api.brevo.com/v3/smtp/email', { 'api-key': brevoKey }, {
          sender: { name: 'DAB UP', email: brevoFrom },
          to: [{ email: recipient }],
          subject,
          textContent: resetMessage(reset.code),
        });
      },
    };
  }

  return undefined;
}
