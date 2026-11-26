const USERS_DEPENDENCIES = {
  /** Public contract (contract/Accounts.ts). Other modules resolve it in their container.ts. */
  Accounts: Symbol.for('users.Accounts'),

  UserRepository: Symbol.for('users.UserRepository'),
  PasswordHasher: Symbol.for('users.PasswordHasher'),
  CreateUserUseCase: Symbol.for('users.CreateUserUseCase'),
  GetUserUseCase: Symbol.for('users.GetUserUseCase'),
  GetMeUseCase: Symbol.for('users.GetMeUseCase'),
  UpdateMeUseCase: Symbol.for('users.UpdateMeUseCase'),
  UserController: Symbol.for('users.UserController'),
} as const;

export { USERS_DEPENDENCIES };
