# typeScript_boilerplate

Boilerplate de API em TypeScript com **Bun + Fastify** para backends SaaS: autenticação, contas, segurança, planos/assinaturas e pagamentos, com observabilidade completa. É o port do [`golang_boilerplate_moduler`](../golang_boilerplate_moduler): mesmos módulos, mesmas regras, mesmo contrato HTTP (paths, JSON em snake_case, status e mensagens).

## Stack

| Camada | Tecnologia |
|---|---|
| Runtime | Bun |
| HTTP | Fastify 5 + `fastify-type-provider-zod` (validação e OpenAPI a partir de Zod) |
| DI | tsyringe (usado só nos arquivos `container.ts`) |
| Banco | PostgreSQL + TypeORM (`EntitySchema`, driver `pg`), migrations com Flyway |
| Cache | Redis (`RedisClient` do Bun) |
| Auth | JWT HS256 (`fast-jwt`) com refresh token rotativo + bcrypt (`Bun.password`) |
| Email | SMTP (`nodemailer`), MailHog em desenvolvimento |
| Pagamentos | Stripe (`stripe`) atrás de uma porta; adapter `mock` para dev e testes |
| Logs | pino → console (pino-pretty) + OpenTelemetry → Loki |
| Traces / métricas | OpenTelemetry → Tempo / Prometheus, dashboards no Grafana |
| Testes | `bun test` + PGlite (Postgres real em WASM, sem Docker) |

## Arquitetura

Monolito modular com **Clean Architecture** dentro de cada módulo. As regras abaixo são verificadas por `test/architecture.test.ts`; quebrar uma delas faz o `bun test` falhar.

```
src/
├── index.ts            # entrypoint: instrumentação, conexão com o banco, listen, shutdown
├── instrumentation.ts  # OpenTelemetry. Precisa ser o PRIMEIRO import do index.ts
├── container.ts        # composition root: carrega o container de cada módulo
├── server.ts           # buildApp(container): monta o Fastify
├── routes.ts           # resolve os controllers e registra as rotas de cada módulo
├── plugins/            # cors, cookie, rate-limit, swagger
├── config/             # variáveis de ambiente validadas com Zod
├── shared/
│   ├── application/    # UseCase<In, Out> (porta de entrada)
│   ├── domain/         # exceções com código neutro (sem HTTP); portas Cache, Logger, Email, TxManager
│   ├── infra/          # http (auth/Principal, hooks, mappers), observability, persistence (TxManager,
│   │                   # erros do Postgres), providers (Redis, pino, SMTP + templates)
│   ├── container.ts    # registra os adapters compartilhados e o helper useCaseProvider
│   └── token.ts
└── modules/
    ├── health/         # liveness e readiness
    ├── users/          # contas: perfil e credenciais
    ├── auth/           # sessões: tokens, refresh com rotação, verificação de email, reset de senha
    ├── security/       # atividades suspeitas e bloqueio de conta
    ├── plans/          # planos, assinaturas, webhooks de pagamento
    └── payments/       # adapters de gateway (Stripe, mock) das portas de plans
```

### Dentro de um módulo

```
modules/<m>/
├── contract/           # API pública do módulo para os outros (interfaces + tipos)
├── domain/
│   ├── models/         # agregados com comportamento (estado privado, create/restore/snapshot)
│   ├── errors.ts       # <M>Errors: fábricas das exceções do módulo
│   ├── providers/      # portas para serviços externos (PasswordHasher, TokenProvider, PaymentGateway...)
│   └── repositories/   # interfaces de repositório
├── application/
│   ├── usecases/       # casos de uso + DTOs de entrada e saída
│   └── services/       # serviços de aplicação (ex.: AccountService implementa o contract)
├── infra/
│   ├── http/           # controller, presenter, schemas Zod, rotas
│   ├── persistence/    # EntitySchema do TypeORM + repositórios
│   └── providers/      # adapters das portas (bcrypt, JWT, SMTP...)
├── container.ts        # wiring do módulo: única parte que conhece as classes concretas
└── token.ts            # tokens de DI
```

### Regras de dependência

| Camada | Pode importar |
|---|---|
| `domain` | `domain` do próprio módulo ou de `shared`. Nenhum pacote npm (só builtins `node:`) |
| `contract` | `domain` e `contract` |
| `application` | `domain`, `contract`, `application`. Nenhum pacote (nem tsyringe, OTel ou Fastify) |
| `infra` | tudo acima + `config` + pacotes. **Não** usa o container de DI |
| `container.ts` / `token.ts` | tudo, menos os arquivos da raiz |
| raiz (`index`, `server`, `routes`...) | tudo |

- `shared` nunca importa `modules`.
- Um módulo só importa outro via `modules/<outro>/contract`. O `container.ts` dele também pode usar o `token.ts` do outro (é onde os módulos são ligados).
- Exceção única, igual ao Go: `payments` implementa as portas declaradas em `plans/domain/providers`.
- Todo arquivo de `shared/` e `modules/<m>/` fica em uma das pastas acima.

Grafo de módulos (sem ciclos): `auth → users, security` · `plans → users` · `payments → plans`.

### Padrões

- **Agregado encapsulado**: estado privado, construtor estático que valida, métodos de comportamento, `snapshot()`/`restore()` para o repositório. Entidade de domínio não conhece TypeORM nem JSON.
- **Repositório**: `add`/`save` + buscas. "Não achou" é sempre exceção `NOT_FOUND`, nunca `null`.
- **Use case**: classe pura que implementa `UseCase<In, Out>` e recebe as portas pelo construtor. Span e log do resultado vêm do decorator `instrument()`, aplicado no `container.ts` com `useCaseProvider('users.get_me', ...)`.
- **Transação**: `TxManager.withinTx(async () => ...)` no use case. A transação viaja em `AsyncLocalStorage` (o `context` do Go) e os repositórios que estendem `TypeORMRepository` a usam sozinhos. Chamadas a sistemas externos (gateway, SMTP) ficam fora da transação.
- **Autenticação HTTP**: os módulos dependem de `Authenticator` (`shared/infra/http/auth`) e leem `requirePrincipal(request)`; quem implementa é o módulo `auth`.
- **Controller + presenter**: o controller depende da interface `UseCase`. O presenter converte o output no response com o tipo inferido do schema Zod, então se os dois divergirem o `tsc` falha.
- **Erros**: o domínio lança exceções com `ExceptionCode` neutro (`NOT_FOUND`, `CONFLICT`, `EXPIRED`...). `ExceptionHttpMapper` traduz para status HTTP; violações do Postgres (unique, FK, check) viram `CONFLICT`/`FAILED_PRECONDITION`/`VALIDATION`. Erros inesperados são logados uma vez, com a causa, e respondem uma mensagem genérica.
- **Logs**: todo log leva `requestId`, `traceId` e `spanId` automaticamente (mixin do pino). O Grafana usa `traceId` para ligar log e trace.

### Fluxo de uma requisição

```
HTTP Request
  └── Fastify (requestContext → httpMetrics → cors/cookie/rate-limit)
        └── Authenticator.required   (token → use case Authenticate → Principal)
              └── Controller          (schema Zod → input do use case)
                    └── instrument()  (span + log do use case)
                          └── UseCase (regras de aplicação, transação)
                                └── Domínio / repositórios / portas
              └── Presenter           (output → response)
        └── errorHandler              (BaseException → { status, error, message })
```

## Módulos

### Auth (`/auth`)

| Método | Path | Descrição |
|---|---|---|
| `POST` | `/auth/register` | Cria a conta e envia o email de confirmação. Só abre sessão se `REQUIRE_EMAIL_VERIFICATION=false` |
| `POST` | `/auth/login` | Retorna access + refresh token (403 `email not verified` antes da confirmação) |
| `POST` | `/auth/refresh` | Troca o refresh token por um par novo (rotação com detecção de roubo) |
| `GET` | `/auth/confirm-email` | Página do link do email: um formulário que faz o `POST` (abrir o link não altera nada) |
| `POST` | `/auth/confirm-email` | Confirma o email com o token recebido (JSON ou formulário) |
| `POST` | `/auth/resend-verification` | Reenvia o link de confirmação (resposta igual para qualquer email) |
| `POST` | `/auth/forgot-password` | Envia o link de reset (emails desconhecidos respondem igual) |
| `GET` | `/auth/reset-password` | Página do link do email: formulário da senha nova |
| `POST` | `/auth/reset-password` | Define a senha nova com o token de reset e encerra todas as sessões |
| `POST` | `/auth/logout` | Revoga o access token (blacklist no Redis) e todos os refresh tokens |
| `PUT` | `/auth/change-password` | Troca a senha do usuário autenticado e encerra todas as sessões |

- **Refresh tokens** no Postgres: só o hash SHA-256 é salvo, cada token tem `family_id` e pode ser trocado uma vez. Reapresentar um token já usado revoga a família inteira e registra uma atividade `CRITICAL` no módulo security.
- **Dois modos de entrega**: `Authorization: Bearer <token>` (mobile/API) ou, com o header `X-Auth-Mode: cookie`, cookies httpOnly `access_token` e `refresh_token` (web). Um refresh feito com o cookie sempre responde só com cookies.
- **Tokens de confirmação e reset**: o banco guarda só o hash SHA-256; o token em claro existe apenas no link do email.

### Users (`/api/users`)

| Método | Path | Descrição |
|---|---|---|
| `GET` | `/api/users/me` | Perfil do usuário autenticado |
| `PUT` | `/api/users/me` | Atualiza o próprio perfil |
| `POST` | `/api/users` | Cria usuário (admin) |
| `GET` | `/api/users/:id` | Busca usuário por id (admin) |

### Security (`/api/security`)

| Método | Path | Descrição |
|---|---|---|
| `POST` | `/api/security/users/:id/unblock` | Remove o bloqueio de uma conta (admin) |

Política padrão: 3 atividades `CRITICAL` em 1h bloqueiam a conta por 24h (administradores nunca são bloqueados automaticamente).

### Plans e subscriptions

| Método | Path | Descrição |
|---|---|---|
| `GET` | `/api/plans` | Planos ativos, na ordem do catálogo |
| `GET` | `/api/plans/:slug` | Um plano |
| `POST` / `PUT` / `DELETE` | `/api/plans`, `/api/plans/:id` | Cria, altera e desativa planos (admin) |
| `POST` | `/api/subscriptions/checkout` | Abre o checkout no gateway e cria a assinatura pendente |
| `GET` | `/api/subscriptions/me` | Assinatura ativa e o plano dela |
| `POST` | `/api/subscriptions/cancel` | Cancela no gateway e localmente |
| `GET` | `/api/subscriptions/me/status` | Estado da assinatura no gateway |
| `POST` | `/api/subscriptions/me/payment-method` | Troca o meio de pagamento |
| `POST` | `/api/subscriptions/me/portal` | URL do portal de cobrança do gateway |
| `POST` | `/api/subscriptions/:id/refund` | Estorna uma cobrança (admin) |
| `POST` | `/api/webhooks/:gateway` | Webhook do gateway (assinatura verificada, idempotente) |

`FeatureGate.requireFeature('x')` (plans) é um hook para rotas que exigem um recurso do plano.

### Health

| Método | Path | Descrição |
|---|---|---|
| `GET` | `/health` | Liveness: 200 enquanto o processo está de pé |
| `GET` | `/ready` | Readiness: checa Postgres e Redis. 200 ou 503 com o status de cada componente |

## Banco

12 migrations Flyway em `/migrations` (V1–V10 as mesmas do Go; V11 guarda o hash dos tokens de uso único; V12 permite uma assinatura aberta por usuário): `users`, `refresh_tokens`, `suspicious_activities` + `user_security_blocks`, `email_verification_tokens`, `password_reset_tokens`, `plans` + `subscriptions` + `payment_events`, `billing_customers`.

## Rodando

```bash
cp .env.example .env
# Preencha os segredos vazios do .env: JWT_ACCESS_SECRET e JWT_REFRESH_SECRET (`openssl rand -hex 32`, um para cada),
# POSTGRES_PASSWORD, REDIS_PASSWORD e GRAFANA_ADMIN_PASSWORD. A API não sobe com segredos de exemplo.
make infra     # postgres, redis, flyway (aplica migrations), mailhog, otel, grafana...
bun install
bun run dev
```

| Serviço | URL |
|---|---|
| API | http://localhost:3333 |
| Swagger | http://localhost:3333/docs (desligado em produção; `DOCS_ENABLED`) |
| MailHog | http://localhost:8025 |
| Grafana | http://localhost:3001 (usuário `admin`, senha `GRAFANA_ADMIN_PASSWORD`) |

Stack completa em containers: `make start`. Com `PAYMENT_GATEWAY=mock` (padrão do `.env.example`) os pagamentos funcionam sem chaves do Stripe. O mock é recusado com `NODE_ENV=production`; com `stripe`, `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` são obrigatórias. As portas do compose escutam só em `127.0.0.1`.

### Configuração de segurança

| Variável | Padrão | Efeito |
|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | — | Obrigatórias, ≥ 32 caracteres, diferentes entre si, sem valores de exemplo |
| `REQUIRE_EMAIL_VERIFICATION` | `true` | Sem sessão até o email ser confirmado |
| `CORS_ALLOWED_ORIGINS` | vazio | Origens que podem chamar a API do navegador (vazio = nenhuma) |
| `ALLOWED_RETURN_ORIGINS` | origem de `APP_BASE_URL` | Origens aceitas em `success_url`, `cancel_url` e `return_url` |
| `TRUSTED_PROXIES` | vazio | Proxies cujo `X-Forwarded-For` é aceito (IPs ou CIDRs) |
| `RATE_LIMIT_MAX` | `100` | Requisições por minuto e por IP em todas as rotas (contadores no Redis) |
| `RATE_LIMIT_AUTH_MAX` | `10` | Por minuto e por IP nas rotas de credenciais |
| `RATE_LIMIT_ACCOUNT_MAX` | `10` | Tentativas por 15 min em uma mesma conta (login, reset, reenvio) |
| `DOCS_ENABLED` | `false` em produção | Serve `/docs` |
| `DATABASE_SSL`, `REDIS_TLS`, `SMTP_REQUIRE_TLS` | `true` em produção | TLS com verificação de certificado |

## Comandos

```bash
bun run dev        # servidor com hot reload
bun test           # testes: arquitetura, unitários e HTTP contra Postgres real (PGlite)
bun run typecheck  # tsc --noEmit
bun run lint       # biome check
make migrate       # aplica ./migrations com Flyway
make migrate-info  # status das migrations
```

Os testes HTTP sobem um Postgres em memória (PGlite) com as migrations reais, então `bun test` não precisa de Docker. Redis, SMTP e o gateway são substituídos por fakes (`test/fakes.ts`, `test/support/app.ts`).
