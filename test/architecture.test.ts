import { describe, expect, test } from 'bun:test';
import path from 'node:path';

/**
 * Dependency rule (Clean Architecture). Breaking it fails `bun test`.
 *
 * | Layer                     | May import                                          |
 * |---------------------------|-----------------------------------------------------|
 * | domain                    | domain (own module or shared). No packages.         |
 * | contract                  | domain + contract. No packages.                     |
 * | application               | domain + contract + application. No packages.       |
 * | infra                     | everything above + config + packages. No tsyringe.  |
 * | container.ts / token.ts   | anything except the root composition files          |
 * | config                    | config + packages                                   |
 * | root (index, server, ...) | anything                                            |
 *
 * Also:
 * - `node:` builtins count as the standard library and are allowed everywhere (Go allows the stdlib too).
 * - shared never imports modules.
 * - a module reaches another only through `<module>/contract`. Its container.ts may also reference the
 *   other module's DI tokens (`<module>/token`), since wiring is where modules get connected.
 * - payments is the set of gateway adapters of plans: it implements the ports in `plans/domain` (the
 *   one exception, same as the Go boilerplate).
 * - every file in shared/ or modules/<m>/ sits in one of the folders above (catches typos like `aplication`).
 */

const SRC = path.resolve(import.meta.dir, '..', 'src');

const ALIASES: ReadonlyArray<readonly [string, string]> = [
  ['@shared/', 'shared/'],
  ['@modules/', 'modules/'],
  ['@config/', 'config/'],
  ['@/', ''],
];

type Layer = 'domain' | 'contract' | 'application' | 'infra' | 'wiring' | 'config' | 'main' | 'unknown';
type Location = { scope: string; layer: Layer };
const LAYER_DIRS: ReadonlySet<string> = new Set(['domain', 'contract', 'application', 'infra']);
const WIRING_FILES: ReadonlySet<string> = new Set(['container', 'token']);

type Target = { kind: 'internal'; path: string } | { kind: 'package'; name: string };

const ALLOWED: Record<Layer, ReadonlySet<Layer>> = {
  domain: new Set(['domain']),
  contract: new Set(['domain', 'contract']),
  application: new Set(['domain', 'contract', 'application']),
  infra: new Set(['domain', 'contract', 'application', 'infra', 'config']),
  wiring: new Set(['domain', 'contract', 'application', 'infra', 'wiring', 'config']),
  config: new Set(['config']),
  main: new Set(['domain', 'contract', 'application', 'infra', 'wiring', 'config', 'main']),
  unknown: new Set(),
};

function locate(file: string): Location {
  const parts = file.split('/');

  if (parts[0] === 'shared' || parts[0] === 'modules') {
    const isShared = parts[0] === 'shared';
    const scope = isShared ? 'shared' : `modules/${parts[1]}`;
    const first = ((isShared ? parts[1] : parts[2]) ?? '').replace(/\.ts$/, '');
    if (LAYER_DIRS.has(first)) return { scope, layer: first as Layer };
    return { scope, layer: WIRING_FILES.has(first) ? 'wiring' : 'unknown' };
  }

  if (parts[0] === 'config') return { scope: 'config', layer: 'config' };
  return { scope: 'root', layer: 'main' };
}

function resolveTarget(file: string, specifier: string): Target {
  for (const [alias, target] of ALIASES) {
    if (specifier.startsWith(alias)) return { kind: 'internal', path: target + specifier.slice(alias.length) };
  }

  if (specifier.startsWith('.')) {
    return { kind: 'internal', path: path.posix.join(path.posix.dirname(file), specifier) };
  }

  const segments = specifier.split('/');
  const name = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : (segments[0] ?? specifier);
  return { kind: 'package', name };
}

function reachableFromOtherModule(from: Location, to: Location, targetPath: string): boolean {
  if (targetPath.startsWith(`${to.scope}/contract/`)) return true;
  if (from.layer === 'wiring' && targetPath === `${to.scope}/token`) return true;
  return from.scope === 'modules/payments' && to.scope === 'modules/plans' && to.layer === 'domain';
}

function checkImport(file: string, specifier: string): string | null {
  const from = locate(file);
  const target = resolveTarget(file, specifier);

  if (target.kind === 'package') {
    if (target.name.startsWith('node:')) return null;
    if (from.layer === 'domain' || from.layer === 'contract' || from.layer === 'application') {
      return `${from.layer} must not depend on packages ('${target.name}')`;
    }
    if (target.name === 'tsyringe' && from.layer !== 'wiring' && from.layer !== 'main') {
      return 'only container.ts and the composition root may use the DI container';
    }
    return null;
  }

  const to = locate(target.path);

  if (from.scope === 'shared' && to.scope.startsWith('modules/')) {
    return 'shared must not depend on modules';
  }

  const crossModule = from.scope.startsWith('modules/') && to.scope.startsWith('modules/') && from.scope !== to.scope;
  if (crossModule && !reachableFromOtherModule(from, to, target.path)) {
    return `modules talk to each other only through ${to.scope}/contract`;
  }

  if (!ALLOWED[from.layer].has(to.layer)) {
    return `${from.layer} must not depend on ${to.layer}`;
  }

  return null;
}

// Covers `import x from`, `import type {...} from` (multi-line too), `export ... from`, side-effect and dynamic imports.
const IMPORT_PATTERNS = [
  /^\s*(?:import|export)\s+[^'";]*?\sfrom\s*['"]([^'"]+)['"]/gm,
  /^\s*import\s*['"]([^'"]+)['"]/gm,
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
];

function extractImports(source: string): string[] {
  return IMPORT_PATTERNS.flatMap(pattern => [...source.matchAll(pattern)].map(match => match[1] ?? ''));
}

async function listSources(): Promise<string[]> {
  const files: string[] = [];
  for await (const file of new Bun.Glob('**/*.ts').scan({ cwd: SRC })) {
    if (!file.endsWith('.d.ts')) files.push(file.split(path.sep).join('/'));
  }
  return files;
}

async function scanSources(): Promise<Array<{ file: string; specifier: string }>> {
  const result: Array<{ file: string; specifier: string }> = [];

  for (const file of await listSources()) {
    const source = await Bun.file(path.join(SRC, file)).text();
    for (const specifier of extractImports(source)) result.push({ file, specifier });
  }

  return result;
}

describe('architecture', () => {
  test('every module file sits in a known layer', async () => {
    const misplaced = (await listSources()).filter(file => locate(file).layer === 'unknown');
    expect(misplaced).toEqual([]);
  });

  test('source code follows the dependency rule', async () => {
    const imports = await scanSources();
    expect(imports.length).toBeGreaterThan(50);

    const violations = imports.flatMap(({ file, specifier }) => {
      const reason = checkImport(file, specifier);
      return reason ? [`${file} -> ${specifier}: ${reason}`] : [];
    });

    expect(violations).toEqual([]);
  });

  test.each([
    ['modules/health/domain/models/X.ts', '@shared/infra/decorators/trace', 'domain must not depend on infra'],
    ['modules/health/domain/models/X.ts', '../../application/usecases/DTOs/Y', 'domain must not depend on application'],
    ['modules/health/application/usecases/X.ts', 'tsyringe', "application must not depend on packages ('tsyringe')"],
    ['modules/health/application/usecases/X.ts', '@/container', 'application must not depend on main'],
    [
      'modules/health/infra/http/X.ts',
      'tsyringe',
      'only container.ts and the composition root may use the DI container',
    ],
    ['modules/health/infra/http/X.ts', '@modules/health/token', 'infra must not depend on wiring'],
    ['shared/infra/http/X.ts', '@modules/health/domain/enums/HealthStatus', 'shared must not depend on modules'],
    [
      'modules/billing/application/X.ts',
      '@modules/users/domain/User',
      'modules talk to each other only through modules/users/contract',
    ],
    [
      'modules/auth/infra/http/X.ts',
      '@modules/users/token',
      'modules talk to each other only through modules/users/contract',
    ],
    [
      'modules/auth/container.ts',
      '@modules/users/infra/http/controller/UserController',
      'modules talk to each other only through modules/users/contract',
    ],
    [
      'modules/plans/infra/X.ts',
      '@modules/payments/infra/stripe/StripeGateway',
      'modules talk to each other only through modules/payments/contract',
    ],
    ['modules/users/domain/models/X.ts', 'bcryptjs', "domain must not depend on packages ('bcryptjs')"],
  ])('rejects %s -> %s', (file, specifier, reason) => {
    expect(checkImport(file, specifier)).toBe(reason);
  });

  test.each([
    ['modules/health/domain/models/X.ts', '@shared/domain/exceptions/BaseException'],
    ['modules/health/application/usecases/X.ts', '@modules/health/domain/models/ReadinessReport'],
    ['modules/health/infra/http/X.ts', 'fastify'],
    ['modules/health/container.ts', 'tsyringe'],
    ['modules/billing/application/X.ts', '@modules/users/contract/UsersApi'],
    ['modules/auth/container.ts', '@modules/users/token'],
    ['modules/auth/domain/models/X.ts', 'node:crypto'],
    ['modules/payments/infra/stripe/X.ts', '@modules/plans/domain/providers/PaymentGateway'],
  ])('allows %s -> %s', (file, specifier) => {
    expect(checkImport(file, specifier)).toBeNull();
  });

  test('extracts multi-line, type-only, side-effect and re-export imports', () => {
    const source = [
      "import 'reflect-metadata';",
      'import type {',
      '  A,',
      '  B,',
      "} from '@shared/a';",
      "export { c } from './c';",
      'export { d };',
      "const x = await import('./lazy');",
    ].join('\n');

    expect(extractImports(source).sort()).toEqual(['./c', './lazy', '@shared/a', 'reflect-metadata']);
  });
});
