import type { HttpConfig } from '@config/http';
import { authRoutes } from '@modules/auth/infra/http/authRoutes';
import type { AuthController } from '@modules/auth/infra/http/controller/AuthController';
import { AUTH_DEPENDENCIES } from '@modules/auth/token';
import type { HealthController } from '@modules/health/infra/http/controller/HealthController';
import { healthRoutes } from '@modules/health/infra/http/healthRoutes';
import { HEALTH_DEPENDENCIES } from '@modules/health/token';
import type { PlansController } from '@modules/plans/infra/http/controller/PlansController';
import type { WebhookController } from '@modules/plans/infra/http/controller/WebhookController';
import { plansRoutes } from '@modules/plans/infra/http/plansRoutes';
import { PLANS_DEPENDENCIES } from '@modules/plans/token';
import type { SecurityController } from '@modules/security/infra/http/controller/SecurityController';
import { securityRoutes } from '@modules/security/infra/http/securityRoutes';
import { SECURITY_DEPENDENCIES } from '@modules/security/token';
import type { UserController } from '@modules/users/infra/http/controller/UserController';
import { userRoutes } from '@modules/users/infra/http/userRoutes';
import { USERS_DEPENDENCIES } from '@modules/users/token';
import type { Authenticator } from '@shared/infra/http/auth/httpAuth';
import { SHARED_DEPENDENCIES } from '@shared/token';
import type { FastifyPluginCallback } from 'fastify';
import type { DependencyContainer } from 'tsyringe';

/** Resolves each module's controller once, at startup, and mounts its routes. */
function appRoutes(container: DependencyContainer, config: HttpConfig): FastifyPluginCallback {
  return (app, _options, done) => {
    const auth = container.resolve<Authenticator>(SHARED_DEPENDENCIES.Authenticator);

    app.register(healthRoutes(container.resolve<HealthController>(HEALTH_DEPENDENCIES.HealthController)));
    app.register(
      authRoutes(container.resolve<AuthController>(AUTH_DEPENDENCIES.AuthController), auth, {
        ip: config.rateLimit.auth,
        account: config.rateLimit.account,
      }),
    );
    app.register(userRoutes(container.resolve<UserController>(USERS_DEPENDENCIES.UserController), auth));
    app.register(securityRoutes(container.resolve<SecurityController>(SECURITY_DEPENDENCIES.SecurityController), auth));
    app.register(
      plansRoutes(
        container.resolve<PlansController>(PLANS_DEPENDENCIES.PlansController),
        container.resolve<WebhookController>(PLANS_DEPENDENCIES.WebhookController),
        auth,
      ),
    );
    done();
  };
}

export { appRoutes };
