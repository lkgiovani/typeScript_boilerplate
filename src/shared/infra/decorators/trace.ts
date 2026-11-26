import { withSpan } from '@shared/infra/observability/span';

function getClassName(target: object): string {
  if (typeof target === 'function') return target.name;
  return target.constructor.name;
}

/** Method decorator for infra classes (adapters, controllers). Use cases are instrumented with `instrument()`. */
function trace(spanName?: string): MethodDecorator {
  return (_target, propertyKey, descriptor: PropertyDescriptor) => {
    const originalMethod = descriptor.value;
    const methodName = String(propertyKey);

    descriptor.value = function (this: object, ...args: unknown[]) {
      const name = spanName ?? `${getClassName(this)}.${methodName}`;
      return withSpan(name, () => originalMethod.apply(this, args));
    };

    return descriptor;
  };
}

export { trace };
