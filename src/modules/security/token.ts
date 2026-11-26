const SECURITY_DEPENDENCIES = {
  /** Public contract (contract/SecurityContract.ts). Other modules resolve these in their container.ts. */
  BlockChecker: Symbol.for('security.BlockChecker'),
  ActivityReporter: Symbol.for('security.ActivityReporter'),

  SecurityRepository: Symbol.for('security.SecurityRepository'),
  Policy: Symbol.for('security.Policy'),
  RecordActivityUseCase: Symbol.for('security.RecordActivityUseCase'),
  CheckBlockUseCase: Symbol.for('security.CheckBlockUseCase'),
  UnblockUserUseCase: Symbol.for('security.UnblockUserUseCase'),
  SecurityController: Symbol.for('security.SecurityController'),
} as const;

export { SECURITY_DEPENDENCIES };
