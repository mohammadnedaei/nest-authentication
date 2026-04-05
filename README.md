# Nest Auth Module

Production-ready NestJS authentication and user-management module, ready to plug into your projects, with:
- email/password auth
- mobile OTP auth (single request/auth route with intent)
- refresh-token rotation
- password reset
- TOTP-based 2FA + backup codes
- MongoDB + TypeORM
- Swagger docs
- unit + e2e testing

Base URL (dev): `http://localhost:3010/api`  
Swagger UI: `http://localhost:3010/api/docs`

## Table of Contents

- [Features](#features)
- [Major Libraries](#major-libraries)
- [Architecture](#architecture)
- [Entity Model](#entity-model)
- [API Endpoints](#api-endpoints)
- [Service Responsibilities](#service-responsibilities)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Database Notes](#database-notes)
- [Testing](#testing)
- [Scripts](#scripts)
- [Security Notes](#security-notes)

## ✨ Features

- Email registration/login with strong password policy via custom validator.
- Mobile OTP auth with explicit intent:
  - `signup` creates account after OTP verification.
  - `signin` authenticates existing mobile account.
- JWT access + refresh token issuance with configurable expirations.
- Refresh token hashing and server-side validation/rotation.
- Password reset flow with expiring single-use reset tokens.
- Account password change endpoint for authenticated users.
- Full TOTP 2FA lifecycle:
  - setup
  - verify+enable
  - verify
  - disable
  - backup code regeneration
  - status
- Profile retrieval and partial update (`PATCH /users/me`).
- Global validation and serialization interceptors.
- Environment-specific config (`.env.development`, `.env.test`, fallback `.env`).
- Automated test DB cleanup before test runs.


## 🧰 Major Libraries

- `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`
- `@nestjs/config` for environment and config DI
- `@nestjs/jwt`, `passport`, `passport-jwt` for auth
- `@nestjs/typeorm`, `typeorm`, `mongodb` for persistence
- `class-validator`, `class-transformer` for DTO validation/serialization
- `bcrypt` for password/OTP/refresh hashing
- `@nestjs/swagger`, `swagger-ui-express` for API docs
- `jest`, `ts-jest`, `supertest` for testing

## 🏗️ Architecture

```text
src
├── app.module.ts
├── main.ts
├── auth
│   ├── auth.controller.ts
│   ├── auth.service.ts
│   ├── auth.module.ts
│   ├── jwt.strategy.ts
│   ├── jwt-auth.guard.ts
│   ├── two-factor.controller.ts
│   ├── two-factor.service.ts
│   ├── dto/*
│   └── entities/*
├── users
│   ├── users.controller.ts
│   ├── users.service.ts
│   ├── users.module.ts
│   └── dto/*
└── common
    ├── decorators/current-user.decorator.ts
    ├── types/auth-user.type.ts
    └── validators/is-password.decorator.ts
```

## 🧩 Entity Model

```mermaid
erDiagram
    USER {
        ObjectId id
        string email
        string mobile
        string passwordHash
        string refreshTokenHash
        string name
        string firstName
        string lastName
        boolean isActive
        boolean isPremium
        boolean isAdmin
        date createdAt
        date updatedAt
    }

    PASSWORD_RESET_TOKEN {
        ObjectId id
        string token
        string userId
        date expiresAt
        date usedAt
        date createdAt
    }

    TWO_FACTOR_AUTH {
        ObjectId id
        string userId
        string secret
        string[] backupCodes
        boolean enabled
        date enabledAt
        date createdAt
        date updatedAt
    }

    MOBILE_OTP {
        ObjectId id
        string mobile
        string purpose
        string codeHash
        date expiresAt
        date consumedAt
        date createdAt
    }

    USER ||--o{ PASSWORD_RESET_TOKEN : "userId"
    USER ||--o| TWO_FACTOR_AUTH : "userId"
    USER ||--o{ MOBILE_OTP : "mobile"
```

> Note: MongoDB relations are modeled at the application level via `userId` and `mobile` fields (not SQL foreign keys).

## 🔌 API Endpoints

All routes are prefixed with `/api`.

### 🔐 Auth

| Method | Path | Description | Auth |
|---|---|---|---|
| POST | `/auth/register` | Register with email/password | No |
| POST | `/auth/login` | Login with email/password | No |
| POST | `/auth/mobile/otp/request` | Request mobile OTP (`intent: signup/signin`) | No |
| POST | `/auth/mobile/otp/auth` | Authenticate mobile OTP (`intent: signup/signin`) | No |
| POST | `/auth/refresh` | Refresh access/refresh tokens | No |
| POST | `/auth/password-reset/request` | Request password reset token | No |
| GET | `/auth/password-reset/validate/:token` | Validate reset token | No |
| POST | `/auth/password-reset/reset` | Reset password by token | No |
| POST | `/auth/change-password` | Change current password | Bearer |

### 👤 Users

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/users/me` | Get current user profile | Bearer |
| PATCH | `/users/me` | Partial profile update | Bearer |

### 🛡️ 2FA

| Method | Path | Description | Auth |
|---|---|---|---|
| POST | `/auth/2fa/users/:userId/setup` | Setup 2FA secret + backup codes | Bearer |
| POST | `/auth/2fa/users/:userId/verify-enable` | Verify code and enable 2FA | Bearer |
| POST | `/auth/2fa/users/:userId/verify` | Verify TOTP/backup code | Bearer |
| DELETE | `/auth/2fa/users/:userId` | Disable 2FA | Bearer |
| POST | `/auth/2fa/users/:userId/backup-codes/regenerate` | Regenerate backup codes | Bearer |
| GET | `/auth/2fa/users/:userId/status` | Get 2FA status | Bearer |

## ⚙️ Service Responsibilities

- `AuthService`
  - registration and login flows
  - mobile OTP request/consumption
  - token issue/refresh/rotation
  - password reset + password change
- `UsersService`
  - user persistence and lookups
  - email/mobile normalization
  - profile updates with uniqueness checks
  - public user projection
- `TwoFactorService`
  - TOTP secret generation and verification
  - backup code hashing and rotation
  - enable/disable/status lifecycle

## 🚀 Getting Started

### 1) Clone and install

```bash
git clone <your-repository-url>
cd <project-folder>
npm install
```

### 2) Start MongoDB

Ensure local MongoDB is running at the URL used in `.env.development`:

```env
DATABASE_URL="mongodb://localhost:27017/nest-auth-dev"
```

### 3) Configure environment

Create all three files and keep development/test isolated:
- `.env` (base fallback template)
- `.env.development` (development values)
- `.env.test` (test values)

### 4) Run the app

```bash
# development
npm run start:dev

# production build + run
npm run build
npm run start:prod
```

Then open:
- API base: `http://localhost:3010/api`
- Swagger: `http://localhost:3010/api/docs`

## 🔧 Environment Configuration

Important keys:

```env
DATABASE_URL=...
JWT_SECRET=...
JWT_REFRESH_SECRET=...
ACCESS_TOKEN_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_IN=7d
PASSWORD_HASH_ROUNDS=12
OTP_HASH_ROUNDS=10
PORT=3010
```

Use this base template in `.env`:

```env
# Core database connection
DATABASE_URL="mongodb://localhost:27017/nest-auth"

# JWT secret for access and refresh tokens
JWT_SECRET="change-this-secret-in-production"
JWT_REFRESH_SECRET="change-this-refresh-secret-in-production"
ACCESS_TOKEN_EXPIRES_IN="15m"
REFRESH_TOKEN_EXPIRES_IN="7d"
PASSWORD_HASH_ROUNDS=12
OTP_HASH_ROUNDS=10

# Optional Nest application port (defaults to 3000 if unset)
PORT=3010
```

Then make `.env.development` and `.env.test` different from each other, for example:

```env
# .env.development
DATABASE_URL="mongodb://localhost:27017/nest-auth-dev"
PORT=3010
PASSWORD_HASH_ROUNDS=12
OTP_HASH_ROUNDS=10
```

```env
# .env.test
DATABASE_URL="mongodb://localhost:27017/nest-auth-test"
PORT=3011
PASSWORD_HASH_ROUNDS=10
OTP_HASH_ROUNDS=8
REFRESH_TOKEN_EXPIRES_IN="1d"
```

Behavior:
- When `NODE_ENV=test`, app loads `.env.test` then `.env`.
- Otherwise app loads `.env.development` then `.env`.

## 🗄️ Database Notes

- ORM: TypeORM (`mongodb` driver).
- Entities are auto-registered in `AppModule`.
- `synchronize` is enabled outside production.
- Unique sparse indexes are used on `User.email` and `User.mobile`.

## 🧪 Testing

Before tests, `test/global-before.ts`:
- forces `NODE_ENV=test`
- loads test env values
- connects to MongoDB
- drops the test database for clean runs

Run tests:

```bash
# unit tests
npm run test -- --runInBand

# e2e tests
npm run test:e2e -- --runInBand

# coverage
npm run test:cov
```

### ✅ Passed Test Suites (Current)

Unit test suites:
- `AppController`
- `AuthController`
- `AuthService`
- `TwoFactorService`
- `UsersService`

E2E suite:
- `Auth and Users (e2e)`

### 🔍 Covered Scenarios by `describe` / `it`

`describe('AuthService')`
- `it('should be defined')`
- `it('registers an email user and issues tokens')`
- `it('rejects duplicate email registration')`
- `it('routes OTP request by signup intent')`
- `it('routes OTP request by signin intent and rejects unknown mobile')`
- `it('completes mobile signup auth with valid OTP')`
- `it('fails mobile signin auth when user does not exist')`
- `it('refreshes tokens from valid refresh token')`
- `it('changes password when current password is valid')`

`describe('AuthController')`
- `it('should be defined')`
- `it('delegates mobile OTP request to service')`
- `it('delegates mobile OTP auth to service')`

`describe('UsersService')`
- `it('creates email user with normalized email and derived name')`
- `it('creates mobile user with derived fallback name')`
- `it('returns null for invalid object id')`
- `it('throws on duplicate email update')`
- `it('throws when updating non-existing user')`

`describe('TwoFactorService')`
- `it('rejects setup when user does not exist')`
- `it('returns true verify when 2fa is not enabled')`
- `it('enables 2fa when code is valid')`
- `it('disables 2fa with valid verification')`
- `it('throws disable when code is invalid')`

`describe('Auth and Users (e2e)')`
- `it('registers with email/password')`
- `it('logs in with email/password')`
- `it('refreshes tokens')`
- `it('requests mobile OTP for signup')`
- `it('authenticates mobile signup with OTP')`
- `it('requests mobile OTP for signin')`
- `it('authenticates mobile signin with OTP')`
- `it('updates current user profile via users/me patch')`
- `it('reads current user profile via users/me get')`
- `it('sets up 2FA for authenticated user')`
- `it('enables 2FA with valid TOTP')`
- `it('returns enabled 2FA status')`
- `it('verifies 2FA TOTP code')`
- `it('regenerates backup codes with valid TOTP')`
- `it('disables 2FA with backup code')`
- `it('prevents managing another user 2FA')`
- `it('changes password for email user')`
- `it('logs in with changed password')`
- `it('requests and validates password reset token')`
- `it('resets password using reset token')`

## 📜 Scripts

- `npm run start` - start app
- `npm run start:dev` - watch mode
- `npm run build` - compile TypeScript
- `npm run start:prod` - run compiled build
- `npm run lint` - lint/fix
- `npm run test` - unit tests
- `npm run test:e2e` - e2e tests
- `npm run test:cov` - coverage

## 🔒 Security Notes

- Passwords, refresh tokens, and OTPs are hashed before persistence.
- Password policy is enforced via a dedicated validator decorator.
- OTP format is strictly numeric (6 digits).
- Sensitive fields are excluded from serialized entities.
- Token expiration and hashing rounds are environment-configurable.

## 👨‍💻 Author

- **Mohammad Nedaei**
- GitHub: [@mohammadnedaei](https://github.com/mohammadnedaei)
