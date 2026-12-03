import { appConfig } from '@config/app';
import { authPolicyConfig, jwtConfig } from '@config/auth';
import { AuthenticateUseCase } from '@modules/auth/application/usecases/AuthenticateUseCase';
import { ChangePasswordUseCase } from '@modules/auth/application/usecases/ChangePasswordUseCase';
import { ConfirmEmailUseCase } from '@modules/auth/application/usecases/ConfirmEmailUseCase';
import type {
  AuthenticateInput,
  ChangePasswordInput,
  ConfirmEmailInput,
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  SessionOutput,
  TokensOutput,
} from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { ForgotPasswordUseCase } from '@modules/auth/application/usecases/ForgotPasswordUseCase';
import { LoginUseCase } from '@modules/auth/application/usecases/LoginUseCase';
import { LogoutUseCase } from '@modules/auth/application/usecases/LogoutUseCase';
import { RefreshTokenUseCase } from '@modules/auth/application/usecases/RefreshTokenUseCase';
import { RegisterUseCase } from '@modules/auth/application/usecases/RegisterUseCase';
import { ResendVerificationUseCase } from '@modules/auth/application/usecases/ResendVerificationUseCase';
import { ResetPasswordUseCase } from '@modules/auth/application/usecases/ResetPasswordUseCase';
import type { TokenClaims } from '@modules/auth/domain/models/Tokens';
import type { TokenBlacklist, TokenProvider, VerificationMailer } from '@modules/auth/domain/providers/TokenProvider';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import { AuthMiddleware } from '@modules/auth/infra/http/AuthMiddleware';
import { AuthController } from '@modules/auth/infra/http/controller/AuthController';
import {
  EmailVerificationTokenEntity,
  PasswordResetTokenEntity,
  RefreshTokenEntity,
} from '@modules/auth/infra/persistence/typeOrm/AuthEntities';
import { TypeORMRefreshTokenRepository } from '@modules/auth/infra/persistence/typeOrm/TypeORMRefreshTokenRepository';
import { TypeORMVerificationTokenRepository } from '@modules/auth/infra/persistence/typeOrm/TypeORMVerificationTokenRepository';
import { CacheTokenBlacklist } from '@modules/auth/infra/providers/CacheTokenBlacklist';
import { EmailVerificationMailer } from '@modules/auth/infra/providers/EmailVerificationMailer';
import { JwtTokenProvider } from '@modules/auth/infra/providers/JwtTokenProvider';
import { AUTH_DEPENDENCIES as AUTH } from '@modules/auth/token';
import { SECURITY_DEPENDENCIES as SECURITY } from '@modules/security/token';
import { USERS_DEPENDENCIES as USERS } from '@modules/users/token';
import type { UseCase } from '@shared/application/UseCase';
import { useCaseProvider } from '@shared/container';
import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import type { EmailProvider } from '@shared/domain/providers/EmailProvider/EmailProvider';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { Authenticator } from '@shared/infra/http/auth/httpAuth';
import { SHARED_DEPENDENCIES as SHARED } from '@shared/token';
import { container, type DependencyContainer } from 'tsyringe';
import type { DataSource, EntitySchema } from 'typeorm';

// Wiring of the module. Only this file knows the concrete classes; use cases stay framework-free.
// Depends on users (Accounts) and security (BlockChecker, ActivityReporter) through their contracts.

container.register<EntitySchema>(SHARED.EntitySchema, { useValue: RefreshTokenEntity });
container.register<EntitySchema>(SHARED.EntitySchema, { useValue: EmailVerificationTokenEntity });
container.register<EntitySchema>(SHARED.EntitySchema, { useValue: PasswordResetTokenEntity });

container.register<RefreshTokenRepository>(AUTH.RefreshTokenRepository, {
  useFactory: c => new TypeORMRefreshTokenRepository(c.resolve<DataSource>(SHARED.DataSource)),
});

container.register<VerificationTokenRepository>(AUTH.VerificationTokenRepository, {
  useFactory: c => new TypeORMVerificationTokenRepository(c.resolve<DataSource>(SHARED.DataSource)),
});

container.register<TokenProvider>(AUTH.TokenProvider, { useFactory: () => new JwtTokenProvider(jwtConfig) });

container.register<TokenBlacklist>(AUTH.TokenBlacklist, {
  useFactory: c => new CacheTokenBlacklist(c.resolve<CacheProvider>(SHARED.CacheProvider)),
});

container.register<VerificationMailer>(AUTH.VerificationMailer, {
  useFactory: c => new EmailVerificationMailer(c.resolve<EmailProvider>(SHARED.EmailProvider), appConfig),
});

const logger = (c: DependencyContainer) => c.resolve<LoggerProvider>(SHARED.Logger);
const background = (c: DependencyContainer) => c.resolve<BackgroundTasks>(SHARED.BackgroundTasks);

container.register<UseCase<RegisterInput, SessionOutput>>(
  AUTH.RegisterUseCase,
  useCaseProvider(
    'auth.register',
    c =>
      new RegisterUseCase(
        c.resolve(USERS.Accounts),
        c.resolve(AUTH.TokenProvider),
        c.resolve(AUTH.RefreshTokenRepository),
        c.resolve(AUTH.VerificationTokenRepository),
        c.resolve(AUTH.VerificationMailer),
        c.resolve(SHARED.TxManager),
        logger(c),
        authPolicyConfig,
      ),
  ),
);

container.register<UseCase<LoginInput, SessionOutput>>(
  AUTH.LoginUseCase,
  useCaseProvider(
    'auth.login',
    c =>
      new LoginUseCase(
        c.resolve(USERS.Accounts),
        c.resolve(SECURITY.BlockChecker),
        c.resolve(AUTH.TokenProvider),
        c.resolve(AUTH.RefreshTokenRepository),
        logger(c),
        authPolicyConfig,
      ),
  ),
);

container.register<UseCase<RefreshTokenInput, TokensOutput>>(
  AUTH.RefreshTokenUseCase,
  useCaseProvider(
    'auth.refresh_token',
    c =>
      new RefreshTokenUseCase(
        c.resolve(USERS.Accounts),
        c.resolve(SECURITY.BlockChecker),
        c.resolve(SECURITY.ActivityReporter),
        c.resolve(AUTH.TokenProvider),
        c.resolve(AUTH.RefreshTokenRepository),
        c.resolve(SHARED.TxManager),
        logger(c),
      ),
  ),
);

container.register<UseCase<LogoutInput, void>>(
  AUTH.LogoutUseCase,
  useCaseProvider(
    'auth.logout',
    c => new LogoutUseCase(c.resolve(AUTH.TokenBlacklist), c.resolve(AUTH.RefreshTokenRepository)),
  ),
);

container.register<UseCase<ConfirmEmailInput, void>>(
  AUTH.ConfirmEmailUseCase,
  useCaseProvider(
    'auth.confirm_email',
    c =>
      new ConfirmEmailUseCase(
        c.resolve(AUTH.VerificationTokenRepository),
        c.resolve(USERS.Accounts),
        c.resolve(SHARED.TxManager),
      ),
  ),
);

container.register<UseCase<ForgotPasswordInput, void>>(
  AUTH.ForgotPasswordUseCase,
  useCaseProvider(
    'auth.forgot_password',
    c =>
      new ForgotPasswordUseCase(
        c.resolve(USERS.Accounts),
        c.resolve(AUTH.VerificationTokenRepository),
        c.resolve(AUTH.VerificationMailer),
        background(c),
      ),
  ),
);

container.register<UseCase<ResendVerificationInput, void>>(
  AUTH.ResendVerificationUseCase,
  useCaseProvider(
    'auth.resend_verification',
    c =>
      new ResendVerificationUseCase(
        c.resolve(USERS.Accounts),
        c.resolve(AUTH.VerificationTokenRepository),
        c.resolve(AUTH.VerificationMailer),
        background(c),
      ),
  ),
);

container.register<UseCase<ResetPasswordInput, void>>(
  AUTH.ResetPasswordUseCase,
  useCaseProvider(
    'auth.reset_password',
    c =>
      new ResetPasswordUseCase(
        c.resolve(AUTH.VerificationTokenRepository),
        c.resolve(USERS.Accounts),
        c.resolve(AUTH.RefreshTokenRepository),
        c.resolve(SHARED.TxManager),
      ),
  ),
);

container.register<UseCase<ChangePasswordInput, void>>(
  AUTH.ChangePasswordUseCase,
  useCaseProvider(
    'auth.change_password',
    c =>
      new ChangePasswordUseCase(
        c.resolve(USERS.Accounts),
        c.resolve(AUTH.RefreshTokenRepository),
        c.resolve(AUTH.VerificationTokenRepository),
        c.resolve(SHARED.TxManager),
      ),
  ),
);

container.register<UseCase<AuthenticateInput, TokenClaims>>(
  AUTH.AuthenticateUseCase,
  useCaseProvider(
    'auth.authenticate',
    c =>
      new AuthenticateUseCase(
        c.resolve(AUTH.TokenProvider),
        c.resolve(AUTH.TokenBlacklist),
        c.resolve(SECURITY.BlockChecker),
        c.resolve(USERS.Accounts),
      ),
  ),
);

container.register<AuthController>(AUTH.AuthController, {
  useFactory: c =>
    new AuthController(
      c.resolve(AUTH.RegisterUseCase),
      c.resolve(AUTH.LoginUseCase),
      c.resolve(AUTH.RefreshTokenUseCase),
      c.resolve(AUTH.LogoutUseCase),
      c.resolve(AUTH.ConfirmEmailUseCase),
      c.resolve(AUTH.ForgotPasswordUseCase),
      c.resolve(AUTH.ResetPasswordUseCase),
      c.resolve(AUTH.ChangePasswordUseCase),
      c.resolve(AUTH.ResendVerificationUseCase),
      {
        accessMaxAgeSeconds: jwtConfig.accessExpiryMinutes * 60,
        refreshMaxAgeSeconds: jwtConfig.refreshExpiryDays * 24 * 60 * 60,
      },
    ),
});

// The Authenticator every module's routes use (shared/infra/http/auth/httpAuth.ts).
container.register<Authenticator>(SHARED.Authenticator, {
  useFactory: c => new AuthMiddleware(c.resolve(AUTH.AuthenticateUseCase)),
});
