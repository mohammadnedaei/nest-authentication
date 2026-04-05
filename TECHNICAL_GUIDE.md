# Nest Auth Module - Technical Guide

This document is a technical reference for developers integrating or extending this NestJS authentication module.

It explains:
- system architecture
- module boundaries
- entities and data model
- endpoint contracts and runtime behavior
- service internals (what each method does and how)
- authentication/security flow
- environment and test behavior

---

## 1) High-Level Architecture

The module is organized into three main domains:

- `auth`: authentication, token lifecycle, mobile OTP, password reset, 2FA
- `users`: user lookup, normalization, profile updates, public projection
- `common`: shared decorators/types/validators (`@CurrentUser`, `AuthUser`, `@IsPassword`)

Core runtime pipeline:

1. Request enters controller (`auth`, `users`, `2fa`)
2. DTO validation runs through global `ValidationPipe`
3. Guard checks JWT where required (`JwtAuthGuard`)
4. Controller delegates business logic to service
5. Service accesses MongoDB through TypeORM `MongoRepository`
6. Response is serialized (global `ClassSerializerInterceptor`)

Global app behavior:
- Global API prefix: `/api`
- Swagger docs: `/api/docs`
- Global validation:
  - `whitelist: true`
  - `forbidNonWhitelisted: true`
  - `transform: true`
- Serialization interceptor enabled globally

---

## 2) Modules and Responsibilities

## `AppModule`

Responsibilities:
- environment bootstrap with `ConfigModule`
- MongoDB connection with `TypeOrmModule.forRootAsync`
- entity registration:
  - `User`
  - `PasswordResetToken`
  - `TwoFactorAuth`
  - `MobileOtp`
- imports `UsersModule` and `AuthModule`

Environment strategy:
- `NODE_ENV=test` -> loads `.env.test`, then fallback `.env`
- otherwise -> loads `.env.development`, then fallback `.env`

## `AuthModule`

Responsibilities:
- registers auth controllers and services
- configures JWT signing
- exposes 2FA service
- injects repositories for auth-side entities

Wiring:
- `AuthController`
- `TwoFactorController`
- `AuthService`
- `TwoFactorService`
- `JwtStrategy`

## `UsersModule`

Responsibilities:
- provides user repository access
- exposes `UsersService` for auth/domain modules
- owns user profile endpoints (`/users/me`)

---

## 3) Data Model (MongoDB via TypeORM)

## `User` (`users` collection)

Key fields:
- identity: `id` (`ObjectId`)
- login identifiers: `email` (unique sparse), `mobile` (unique sparse)
- credentials: `passwordHash`, `refreshTokenHash`
- profile: `name`, `firstName`, `lastName`, `avatarUrl`, `dateOfBirth`, `gender`, `timeZone`, `locale`
- status flags: `isActive`, `isPremium`, `isAdmin`, `deactivatedAt`
- meta: `createdAt`, `updatedAt`

Security:
- `passwordHash` and `refreshTokenHash` are excluded from serialization at entity level

## `PasswordResetToken` (`password_reset_tokens` collection)

Fields:
- `token` (unique)
- `userId` (string reference to user id)
- `expiresAt`
- `usedAt` (nullable for one-time use)
- `createdAt`

Purpose:
- tracks reset token lifecycle and replay prevention

## `TwoFactorAuth` (`two_factor_auth` collection)

Fields:
- `userId` (unique; one 2FA record per user)
- `secret` (base32 secret for TOTP)
- `backupCodes` (hashed strings)
- `enabled`, `enabledAt`
- `createdAt`, `updatedAt`

Purpose:
- stores enrollment state and backup-code inventory

## `MobileOtp` (`mobile_otps` collection)

Fields:
- `mobile`
- `purpose` (`signup` or `signin`)
- `codeHash`
- `expiresAt`
- `consumedAt`
- `createdAt`

Purpose:
- OTP challenge records with expiration and one-time consumption

---

## 4) Authentication and Authorization Model

## Access token
- signed using `JWT_SECRET`
- expiry from `ACCESS_TOKEN_EXPIRES_IN`
- payload includes:
  - `sub` (user id)
  - `email` (nullable)
  - `mobile` (nullable)

## Refresh token
- signed using `JWT_REFRESH_SECRET` (fallback to `JWT_SECRET`)
- expiry from `REFRESH_TOKEN_EXPIRES_IN`
- plain token is never persisted directly
- persisted as bcrypt hash in `User.refreshTokenHash`

## Protected endpoints
- guarded by `JwtAuthGuard`
- user claims exposed to handlers through `@CurrentUser()` decorator
- `TwoFactorController` also enforces resource ownership (`userId` in route must match JWT subject)

---

## 5) Services: Deep Technical Behavior

## `UsersService`

Main concern: user data consistency and safe projection.

Core methods:

- `normalizeEmail(email)`
  - trims and lowercases for canonical lookups
- `normalizeMobile(mobile)`
  - trims and strips spaces
- `parseObjectId(id)`
  - guards invalid ObjectId strings
- `findById/findByEmail/findByMobile`
  - normalized lookups with null-safe behavior
- `createEmailUser({ email, passwordHash })`
  - creates active user with derived default `name`
- `createMobileUser({ mobile })`
  - creates active user without password hash
- `updateRefreshTokenHash(userId, hash | null)`
  - used by auth token rotation
- `setPasswordHash(userId, hash)`
- `setPasswordAndClearRefresh(userId, hash)`
  - used in password reset to force session invalidation
- `toPublicUser(user)`
  - canonical response projection returned by controllers/services
- `updateProfile(userId, dto)`
  - partial update
  - uniqueness enforcement for email/mobile
  - field-level assignments only for supplied values

## `AuthService`

Main concern: credentials auth, OTP auth, token lifecycle, password recovery.

Internal helpers:
- token/OTP generation:
  - `generateToken()` -> secure 32-byte random hex
  - `generateOtp()` -> 6-digit numeric OTP
- security helpers:
  - `isNumericOtp()`
  - `saveRefreshToken()` -> bcrypt hash + persist
- config-backed getters:
  - `passwordSaltRounds`, `otpSaltRounds`
  - `accessTokenExpiresIn`, `refreshTokenExpiresIn`, `refreshTokenSecret`
- mobile OTP management:
  - `setUsedMobileOtps()`
  - `createMobileOtp()`
  - `consumeValidMobileOtp()` (latest active OTP, expiry check, one-time consume)

Business methods:

- `register(dto)`
  - rejects duplicate email
  - hashes password using configured rounds
  - creates user via `UsersService`
  - issues access/refresh tokens
  - stores hashed refresh token

- `login(dto)`
  - finds user by normalized email
  - verifies password hash
  - issues and rotates tokens

- `requestMobileOtp(mobile, intent)`
  - routes to signup/signin checks:
    - signup: mobile must not exist
    - signin: mobile must exist
  - creates OTP challenge
  - production behavior: returns only metadata
  - non-production behavior: includes OTP in response for local/dev testing

- `mobileOtpAuth(dto)`
  - routes by `intent`:
    - signup path creates new mobile account after OTP consumption
    - signin path authenticates existing mobile account after OTP consumption
  - issues and persists token rotation in both flows

- `refresh(refreshToken)`
  - verifies refresh JWT with refresh secret
  - loads user and compares bcrypt hash
  - rotates to new token pair and updates stored hash

- `requestPasswordReset(email)`
  - generic success response pattern to avoid account enumeration
  - invalidates prior unused tokens
  - creates one-hour reset token

- `validateResetToken(token)`
  - checks existence, used/expired state
  - resolves target user and returns summary

- `resetPassword(token, newPassword)`
  - validates token state
  - hashes new password
  - updates password and clears refresh hash
  - marks reset token as used

- `changePassword(userId, currentPassword, newPassword)`
  - authenticated path
  - verifies current hash then updates password hash

## `TwoFactorService`

Main concern: TOTP enrollment/verification and backup-code lifecycle.

Core behavior:

- setup:
  - `setupTwoFactor(userId)`
  - rejects if user does not exist or 2FA already enabled
  - generates base32 secret and backup codes
  - stores hashed backup codes
  - returns:
    - secret
    - `otpauth://` URL
    - QR URL for authenticator apps
    - plain backup codes (one-time reveal)

- enable:
  - `verifyAndEnable(userId, code)`
  - verifies initial TOTP and flips enabled state

- verify:
  - `verify(userId, code)`
  - returns `true` if 2FA not enabled
  - otherwise validates TOTP first, then backup code fallback
  - consumes backup code on successful usage

- disable:
  - `disable(userId, code)`
  - requires successful verification
  - removes 2FA record for user

- regenerate:
  - `regenerateBackupCodes(userId, code)`
  - requires valid current TOTP
  - replaces stored backup codes and returns new plain set

- status:
  - `getStatus(userId)` -> enabled flag, enabledAt, remaining backup count
  - `isRequired(userId)` -> boolean helper

TOTP implementation details:
- algorithm: HMAC-SHA1
- period: 30s
- digits: 6
- skew window: previous/current/next step

---

## 6) Controllers and Endpoint Catalog

All endpoints are prefixed with `/api`.

## Auth (`AuthController`)

- `POST /auth/register`
  - input: email/password
  - output: public user + access token + refresh token

- `POST /auth/login`
  - input: email/password
  - output: public user + access token + refresh token

- `POST /auth/mobile/otp/request`
  - input: mobile + `intent` (`signup` | `signin`)
  - output: OTP dispatch metadata (OTP included in non-production)

- `POST /auth/mobile/otp/auth`
  - input: mobile + otp + `intent`
  - output: public user + access token + refresh token

- `POST /auth/refresh`
  - input: refresh token
  - output: rotated token pair + public user

- `POST /auth/password-reset/request`
  - input: email
  - output: generic message (+ token metadata in current non-production behavior)

- `GET /auth/password-reset/validate/:token`
  - output: token validity + associated user summary

- `POST /auth/password-reset/reset`
  - input: token + new password
  - output: success message

- `POST /auth/change-password` (Bearer required)
  - input: current password + new password
  - output: success message

## Users (`UsersController`)

- `GET /users/me` (Bearer required)
  - output: current authenticated public user

- `PATCH /users/me` (Bearer required)
  - input: partial profile DTO
  - output: updated public user

## 2FA (`TwoFactorController`, Bearer required globally)

- `POST /auth/2fa/users/:userId/setup`
- `POST /auth/2fa/users/:userId/verify-enable`
- `POST /auth/2fa/users/:userId/verify`
- `DELETE /auth/2fa/users/:userId`
- `POST /auth/2fa/users/:userId/backup-codes/regenerate`
- `GET /auth/2fa/users/:userId/status`

Authorization rule:
- all methods assert route `userId` equals authenticated user id

---

## 7) Validation, DTOs, and Serialization

Validation stack:
- DTOs use `class-validator` decorators
- global validation pipe strips unknown fields
- invalid payloads fail fast with 400 responses

Security-oriented DTO validation examples:
- strong password rules through custom `@IsPassword()` decorator
- OTP DTOs enforce numeric 6-digit constraints
- mobile OTP flows enforce explicit intent values

Serialization:
- global `ClassSerializerInterceptor` is enabled
- sensitive entity fields are protected using `@Exclude()`
- response shaping is standardized with `UsersService.toPublicUser()`

---

## 8) Environment, Config, and Runtime Behavior

Important environment variables:
- `DATABASE_URL`
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`
- `ACCESS_TOKEN_EXPIRES_IN`
- `REFRESH_TOKEN_EXPIRES_IN`
- `PASSWORD_HASH_ROUNDS`
- `OTP_HASH_ROUNDS`
- `PORT`

Recommended file split:
- `.env` -> base fallback template
- `.env.development` -> dev database + dev tuning
- `.env.test` -> test database + test-specific token/hash settings

---

## 9) Testing Strategy and Confidence

Test layers:
- unit tests for isolated service/controller behavior
- e2e tests for full HTTP, guard, DTO, and persistence integration

Current coverage focuses on:
- registration/login/refresh
- mobile OTP signup/signin
- user profile read/update
- 2FA setup/enable/verify/regenerate/disable
- password change and password reset lifecycle

Test DB isolation:
- global setup script drops test DB before run
- ensures deterministic test results and no state leakage

---

## 10) Extension Guidance

If you plan to extend this module, common paths are:

- add email verification workflow
- add rate limiting for login/OTP endpoints
- add audit logs for security-sensitive actions
- add account lockout policies for repeated failures
- externalize OTP delivery to SMS provider integration
- split 2FA verification into login challenge step (if required by product policy)

Safe extension principles:
- keep controllers thin; put all logic in services
- keep normalization and uniqueness checks centralized in `UsersService`
- never persist raw secrets/tokens where avoidable
- keep DTO validation strict and explicit
