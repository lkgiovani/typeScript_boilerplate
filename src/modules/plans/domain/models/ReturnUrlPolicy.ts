import { PlansErrors } from '../errors';

/**
 * Where the gateway may send the user after a checkout or the billing portal. Without it, the API
 * would hand out a payment page that ends on any site a caller chose (phishing with a real gateway URL).
 */
class ReturnUrlPolicy {
  private readonly origins: ReadonlySet<string>;

  /** `allowedOrigins`: `scheme://host[:port]` values, e.g. `https://app.example.com`. */
  constructor(allowedOrigins: readonly string[]) {
    this.origins = new Set(allowedOrigins);
  }

  /** INVALID_ARGUMENT unless `url` is an absolute http(s) URL on an allowed origin. */
  ensureAllowed(url: string): void {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw PlansErrors.returnUrlNotAllowed();
    }

    const httpScheme = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    if (!httpScheme || parsed.username || parsed.password || !this.origins.has(parsed.origin)) {
      throw PlansErrors.returnUrlNotAllowed();
    }
  }
}

export { ReturnUrlPolicy };
