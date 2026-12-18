import { OAuth2Client } from 'google-auth-library';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const DEFAULT_GMAIL_CALLBACK_URL = 'https://quicksolutions.onrender.com/auth/google/gmail/callback';
export const DEFAULT_GMAIL_FROM_EMAIL = 'quicksolutioncloud@gmail.com';

export interface EmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

interface GmailConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fromEmail: string;
  refreshToken: string;
}

const getGmailConfig = (): GmailConfig => ({
  clientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
  clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',
  redirectUri: process.env.GMAIL_REDIRECT_URI?.trim() || DEFAULT_GMAIL_CALLBACK_URL,
  fromEmail: process.env.GMAIL_FROM_EMAIL?.trim() || DEFAULT_GMAIL_FROM_EMAIL,
  refreshToken: process.env.GMAIL_REFRESH_TOKEN?.trim() || '',
});

const assertOAuthClientConfig = (config: GmailConfig): void => {
  const missing: string[] = [];
  if (!config.clientId) missing.push('GOOGLE_CLIENT_ID');
  if (!config.clientSecret) missing.push('GOOGLE_CLIENT_SECRET');
  if (missing.length > 0) {
    throw new Error(`Gmail OAuth configuration is missing: ${missing.join(', ')}`);
  }
};

export const createGmailOAuthClient = (): OAuth2Client => {
  const config = getGmailConfig();
  assertOAuthClientConfig(config);
  return new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
};

export const getGmailAuthUrl = (state: string): string => {
  const client = createGmailOAuthClient();
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [GMAIL_SEND_SCOPE],
    state,
  });
};

export const exchangeGmailAuthCode = async (
  code: string
): Promise<{ refreshToken?: string }> => {
  const client = createGmailOAuthClient();
  const { tokens } = await client.getToken(code);
  return {
    refreshToken: tokens.refresh_token || undefined,
  };
};

const sanitizeHeaderValue = (value: string): string =>
  value.replace(/[\r\n]+/g, ' ').trim();

const encodeSubjectUtf8 = (subject: string): string => {
  const clean = sanitizeHeaderValue(subject);
  return `=?UTF-8?B?${Buffer.from(clean, 'utf-8').toString('base64')}?=`;
};

const wrapBase64 = (base64: string): string =>
  base64.match(/.{1,76}/g)?.join('\r\n') || '';

const toBase64 = (content: Buffer | string): string =>
  Buffer.isBuffer(content)
    ? content.toString('base64')
    : Buffer.from(content, 'utf-8').toString('base64');

const toBase64Url = (raw: string): string =>
  Buffer.from(raw, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const buildBodyPart = (html: string, text?: string): string => {
  if (text) {
    const altBoundary = `alt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    return [
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      `--${altBoundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(text, 'utf-8').toString('base64')),
      '',
      `--${altBoundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase64(Buffer.from(html, 'utf-8').toString('base64')),
      '',
      `--${altBoundary}--`,
    ].join('\r\n');
  }

  return [
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(html, 'utf-8').toString('base64')),
  ].join('\r\n');
};

const buildMimeMessage = (
  fromEmail: string,
  options: SendEmailOptions
): string => {
  const recipients = (Array.isArray(options.to) ? options.to : [options.to])
    .map(sanitizeHeaderValue)
    .filter(Boolean)
    .join(', ');

  if (!recipients) {
    throw new Error('At least one recipient email address is required.');
  }

  const headers = [
    `From: "Quick Solutions" <${sanitizeHeaderValue(fromEmail)}>`,
    `To: ${recipients}`,
    `Subject: ${encodeSubjectUtf8(options.subject)}`,
    'MIME-Version: 1.0',
  ];

  const attachments = options.attachments?.filter((att) => att && att.filename) || [];

  if (attachments.length === 0) {
    return [...headers, buildBodyPart(options.html, options.text)].join('\r\n');
  }

  const mixedBoundary = `mixed_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const parts: string[] = [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    buildBodyPart(options.html, options.text),
  ];

  for (const attachment of attachments) {
    const safeFilename = sanitizeHeaderValue(attachment.filename).replace(/"/g, '');
    const contentType = sanitizeHeaderValue(
      attachment.contentType || 'application/octet-stream'
    );
    parts.push(
      '',
      `--${mixedBoundary}`,
      `Content-Type: ${contentType}; name="${safeFilename}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${safeFilename}"`,
      '',
      wrapBase64(toBase64(attachment.content))
    );
  }

  parts.push('', `--${mixedBoundary}--`);
  return parts.join('\r\n');
};

export const sendEmail = async (
  options: SendEmailOptions
): Promise<{ id?: string }> => {
  const config = getGmailConfig();
  const missing: string[] = [];
  if (!config.clientId) missing.push('GOOGLE_CLIENT_ID');
  if (!config.clientSecret) missing.push('GOOGLE_CLIENT_SECRET');
  if (!config.refreshToken) missing.push('GMAIL_REFRESH_TOKEN');
  if (!config.fromEmail) missing.push('GMAIL_FROM_EMAIL');

  if (missing.length > 0) {
    throw new Error(`Gmail API is not configured. Missing: ${missing.join(', ')}`);
  }

  const oauth2Client = createGmailOAuthClient();
  oauth2Client.setCredentials({ refresh_token: config.refreshToken });

  const mimeMessage = buildMimeMessage(config.fromEmail, options);
  const raw = toBase64Url(mimeMessage);

  try {
    const response = await oauth2Client.request<{ id?: string }>({
      url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      method: 'POST',
      data: { raw },
    });

    return { id: response.data?.id };
  } catch (err: any) {
    const apiMessage =
      err?.response?.data?.error?.message ||
      err?.response?.data?.error_description ||
      err?.message ||
      'Unknown Gmail API error';
    throw new Error(`Gmail API send failed: ${apiMessage}`);
  }
};
