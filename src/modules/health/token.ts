const HEALTH_DEPENDENCIES = {
  HealthRepository: Symbol.for('HealthRepository'),
  CheckHealthUseCase: Symbol.for('CheckHealthUseCase'),
  CheckReadinessUseCase: Symbol.for('CheckReadinessUseCase'),
  HealthController: Symbol.for('HealthController'),
} as const;

export { HEALTH_DEPENDENCIES };
