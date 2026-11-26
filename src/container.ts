// Composition root: registers every module. tsyringe needs the reflect polyfill loaded first.
import 'reflect-metadata';
import '@shared/container';
import '@modules/health/container';
import '@modules/users/container';
import '@modules/security/container';
import '@modules/auth/container';
import '@modules/payments/container';
import '@modules/plans/container';

export { container } from 'tsyringe';
