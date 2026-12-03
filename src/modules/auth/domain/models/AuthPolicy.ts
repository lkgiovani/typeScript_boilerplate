/** Rules of the sign-up and sign-in flows that a deployment may relax. */
interface AuthPolicy {
  /**
   * No session until the account email is confirmed. Without it, anyone can register with somebody
   * else's address and hold a session on an account its real owner will later use.
   */
  requireEmailVerification: boolean;
}

export type { AuthPolicy };
