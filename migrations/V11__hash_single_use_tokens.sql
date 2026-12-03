-- Email confirmation and password reset tokens are stored as SHA-256 digests (hex), like the refresh
-- tokens (V2): a copy of the database no longer holds working links. Pending tokens keep working: the
-- digest of each stored token is computed here, and the application hashes what the link carries.

ALTER TABLE email_verification_tokens ADD COLUMN token_hash VARCHAR(64);
UPDATE email_verification_tokens SET token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex');
ALTER TABLE email_verification_tokens ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE email_verification_tokens
    ADD CONSTRAINT uq_email_verification_tokens_token_hash UNIQUE (token_hash);
-- Drops the plaintext column together with its unique constraint and idx_email_verification_tokens_token.
ALTER TABLE email_verification_tokens DROP COLUMN token;

ALTER TABLE password_reset_tokens ADD COLUMN token_hash VARCHAR(64);
UPDATE password_reset_tokens SET token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex');
ALTER TABLE password_reset_tokens ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE password_reset_tokens
    ADD CONSTRAINT uq_password_reset_tokens_token_hash UNIQUE (token_hash);
ALTER TABLE password_reset_tokens DROP COLUMN token;

-- Emails are stored in lower case from now on; accounts created before are found by lower(email).
CREATE INDEX idx_users_email_lower ON users (lower(email));
