// The module's Authenticator is registered under SHARED_DEPENDENCIES.Authenticator (shared/token.ts).
const AUTH_DEPENDENCIES = {
  RefreshTokenRepository: Symbol.for('auth.RefreshTokenRepository'),
  VerificationTokenRepository: Symbol.for('auth.VerificationTokenRepository'),
  TokenProvider: Symbol.for('auth.TokenProvider'),
  TokenBlacklist: Symbol.for('auth.TokenBlacklist'),
  VerificationMailer: Symbol.for('auth.VerificationMailer'),

  RegisterUseCase: Symbol.for('auth.RegisterUseCase'),
  LoginUseCase: Symbol.for('auth.LoginUseCase'),
  RefreshTokenUseCase: Symbol.for('auth.RefreshTokenUseCase'),
  LogoutUseCase: Symbol.for('auth.LogoutUseCase'),
  ConfirmEmailUseCase: Symbol.for('auth.ConfirmEmailUseCase'),
  ForgotPasswordUseCase: Symbol.for('auth.ForgotPasswordUseCase'),
  ResendVerificationUseCase: Symbol.for('auth.ResendVerificationUseCase'),
  ResetPasswordUseCase: Symbol.for('auth.ResetPasswordUseCase'),
  ChangePasswordUseCase: Symbol.for('auth.ChangePasswordUseCase'),
  AuthenticateUseCase: Symbol.for('auth.AuthenticateUseCase'),

  AuthController: Symbol.for('auth.AuthController'),
} as const;

export { AUTH_DEPENDENCIES };
