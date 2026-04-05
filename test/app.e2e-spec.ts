import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import * as crypto from 'crypto';
import { AppModule } from './../src/app.module';
import { ClassSerializerInterceptor } from '@nestjs/common';

describe('Auth and Users (e2e)', () => {
  let app: INestApplication;
  const strongPassword = 'A7!NimbusCore92';
  const newerPassword = 'B8@QuasarShift31';
  const idSuffix = Date.now().toString();
  const email = `user-${idSuffix}@example.com`;
  const mobile = `+1555${idSuffix.slice(-7)}`;
  const mobileEmail = `mobile-${idSuffix}@example.com`;

  let loginAccessToken = '';
  let loginRefreshToken = '';
  let mobileAccessToken = '';
  let mobileSigninAccessToken = '';
  let mobileUserId = '';
  let twoFactorSecret = '';
  let twoFactorBackupCode = '';

  const base32Decode = (encoded: string): Buffer => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const cleanedInput = encoded.toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0;
    let value = 0;
    const output: number[] = [];
    for (const char of cleanedInput) {
      const index = alphabet.indexOf(char);
      if (index === -1) continue;
      value = (value << 5) | index;
      bits += 5;
      if (bits >= 8) {
        output.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return Buffer.from(output);
  };

  const generateTotp = (secret: string, forTimeMs = Date.now()) => {
    const counter = Math.floor(forTimeMs / 1000 / 30);
    const decodedSecret = base32Decode(secret);
    const buffer = Buffer.alloc(8);
    buffer.writeBigInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', decodedSecret);
    hmac.update(buffer);
    const hash = hmac.digest();
    const offset = hash[hash.length - 1] & 0x0f;
    const code =
      ((hash[offset] & 0x7f) << 24) |
      ((hash[offset + 1] & 0xff) << 16) |
      ((hash[offset + 2] & 0xff) << 8) |
      (hash[offset + 3] & 0xff);
    return (code % 1000000).toString().padStart(6, '0');
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers with email/password', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: strongPassword })
      .expect(201);

    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).toHaveProperty('refreshToken');
    expect(res.body.user.email).toBe(email);
  });

  it('logs in with email/password', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: strongPassword })
      .expect(201);

    loginAccessToken = res.body.accessToken;
    loginRefreshToken = res.body.refreshToken;

    expect(loginAccessToken).toBeTruthy();
    expect(loginRefreshToken).toBeTruthy();
  });

  it('refreshes tokens', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: loginRefreshToken })
      .expect(201);

    expect(res.body).toHaveProperty('accessToken');
    expect(res.body).toHaveProperty('refreshToken');
  });

  it('requests mobile OTP for signup', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/mobile/otp/request')
      .send({ mobile, intent: 'signup' })
      .expect(201);

    expect(res.body).toHaveProperty('otp');
  });

  it('authenticates mobile signup with OTP', async () => {
    const requestOtp = await request(app.getHttpServer())
      .post('/api/auth/mobile/otp/request')
      .send({ mobile, intent: 'signup' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/auth/mobile/otp/auth')
      .send({ mobile, otp: requestOtp.body.otp, intent: 'signup' })
      .expect(201);

    mobileAccessToken = res.body.accessToken;
    expect(mobileAccessToken).toBeTruthy();
    expect(res.body.user.mobile).toBe(mobile);
  });

  it('requests mobile OTP for signin', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/mobile/otp/request')
      .send({ mobile, intent: 'signin' })
      .expect(201);

    expect(res.body).toHaveProperty('otp');
  });

  it('authenticates mobile signin with OTP', async () => {
    const requestOtp = await request(app.getHttpServer())
      .post('/api/auth/mobile/otp/request')
      .send({ mobile, intent: 'signin' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/auth/mobile/otp/auth')
      .send({ mobile, otp: requestOtp.body.otp, intent: 'signin' })
      .expect(201);

    mobileSigninAccessToken = res.body.accessToken;
    expect(mobileSigninAccessToken).toBeTruthy();
  });

  it('updates current user profile via users/me patch', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .send({ email: mobileEmail, name: 'Updated Mobile User' })
      .expect(200);

    expect(res.body.email).toBe(mobileEmail);
    expect(res.body.name).toBe('Updated Mobile User');
  });

  it('reads current user profile via users/me get', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .expect(200);

    mobileUserId = res.body.id;
    expect(res.body.email).toBe(mobileEmail);
    expect(res.body.mobile).toBe(mobile);
  });

  it('sets up 2FA for authenticated user', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/auth/2fa/users/${mobileUserId}/setup`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .expect(201);

    twoFactorSecret = res.body.secret;
    twoFactorBackupCode = res.body.backupCodes[0];
    expect(twoFactorSecret).toBeTruthy();
    expect(Array.isArray(res.body.backupCodes)).toBe(true);
  });

  it('enables 2FA with valid TOTP', async () => {
    const code = generateTotp(twoFactorSecret);
    const res = await request(app.getHttpServer())
      .post(`/api/auth/2fa/users/${mobileUserId}/verify-enable`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .send({ code })
      .expect(201);

    expect(res.body.success).toBe(true);
  });

  it('returns enabled 2FA status', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/auth/2fa/users/${mobileUserId}/status`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .expect(200);

    expect(res.body.enabled).toBe(true);
  });

  it('verifies 2FA TOTP code', async () => {
    const code = generateTotp(twoFactorSecret);
    const res = await request(app.getHttpServer())
      .post(`/api/auth/2fa/users/${mobileUserId}/verify`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .send({ code })
      .expect(201);

    expect(res.body.valid).toBe(true);
  });

  it('regenerates backup codes with valid TOTP', async () => {
    const code = generateTotp(twoFactorSecret);
    const res = await request(app.getHttpServer())
      .post(`/api/auth/2fa/users/${mobileUserId}/backup-codes/regenerate`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .send({ code })
      .expect(201);

    expect(Array.isArray(res.body.backupCodes)).toBe(true);
    expect(res.body.backupCodes.length).toBeGreaterThan(0);
    twoFactorBackupCode = res.body.backupCodes[0];
  });

  it('disables 2FA with backup code', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/auth/2fa/users/${mobileUserId}`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .send({ code: twoFactorBackupCode })
      .expect(200);

    expect(res.body.success).toBe(true);
  });

  it('prevents managing another user 2FA', async () => {
    await request(app.getHttpServer())
      .get(`/api/auth/2fa/users/${idSuffix}/status`)
      .set('Authorization', `Bearer ${mobileSigninAccessToken}`)
      .expect(403);
  });

  it('changes password for email user', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${loginAccessToken}`)
      .send({ currentPassword: strongPassword, newPassword: newerPassword })
      .expect(201);

    expect(res.body.message).toBe('Password changed successfully');
  });

  it('logs in with changed password', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: newerPassword })
      .expect(201);

    expect(res.body.accessToken).toBeTruthy();
  });

  it('requests and validates password reset token', async () => {
    const requestRes = await request(app.getHttpServer())
      .post('/api/auth/password-reset/request')
      .send({ email })
      .expect(201);

    const validateRes = await request(app.getHttpServer())
      .get(`/api/auth/password-reset/validate/${requestRes.body.resetToken}`)
      .expect(200);

    expect(validateRes.body.valid).toBe(true);
  });

  it('resets password using reset token', async () => {
    const requestRes = await request(app.getHttpServer())
      .post('/api/auth/password-reset/request')
      .send({ email })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/auth/password-reset/reset')
      .send({ token: requestRes.body.resetToken, newPassword: 'C9#OrbitVector52' })
      .expect(201);

    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'C9#OrbitVector52' })
      .expect(201);
  });
});
