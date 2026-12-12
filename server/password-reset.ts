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

export function getResetMailer() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.DABUP_RESET_EMAIL_FROM?.trim();
  if (!apiKey || !from) return undefined;
  return {
    apiKey,
    async send(recipient: string, reset: { code: string; tokenHash: string }) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `dabup/reset/${reset.tokenHash}`,
        },
        body: JSON.stringify({
          from,
          to: [recipient],
          subject: 'Your DAB UP password reset code',
          text: `Your DAB UP password reset code is ${reset.code}.

Enter this code on the DAB UP password reset screen within 15 minutes. If you did not request a password reset, you can ignore this email.`,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error('Reset email provider declined the message.');
    },
  };
}
