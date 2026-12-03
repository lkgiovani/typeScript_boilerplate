import { escapeHtml } from '@shared/infra/providers/EmailProvider/renderTemplate';

/** Shape of the single-use tokens the emailed links carry (generateSecureToken: 32 random bytes, hex). */
const LINK_TOKEN = /^[a-f0-9]{64}$/;

function isLinkToken(value: string | undefined): value is string {
  return value !== undefined && LINK_TOKEN.test(value);
}

/**
 * A minimal page with no script and no external resource: the API's Content-Security-Policy
 * (plugins/security.ts) allows neither. Every interpolated value is HTML-escaped by the callers.
 */
function page(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
</head>
<body>
<main>
<h1>${escapeHtml(title)}</h1>
${body}
</main>
</body>
</html>`;
}

function messagePage(title: string, message: string): string {
  return page(title, `<p>${escapeHtml(message)}</p>`);
}

/**
 * Landing page of the confirmation link. Opening the link changes nothing (mail scanners and link
 * previews open it too); the user confirms with a POST.
 */
function confirmEmailPage(token: string): string {
  return page(
    'Confirm your email',
    `<form method="post" action="/auth/confirm-email">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<button type="submit">Confirm email</button>
</form>`,
  );
}

/** Landing page of the password reset link: asks for the new password and posts it with the token. */
function resetPasswordPage(token: string): string {
  return page(
    'Reset your password',
    `<form method="post" action="/auth/reset-password">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<label for="new_password">New password</label>
<input id="new_password" name="new_password" type="password" autocomplete="new-password" minlength="8" required>
<button type="submit">Set new password</button>
</form>`,
  );
}

export { confirmEmailPage, isLinkToken, messagePage, resetPasswordPage };
