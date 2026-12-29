import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { authGuard, guestGuard } from '../../Guards/auth.guard';
import { AuthService } from '../../Services/auth.service';

describe('HU-02: guards de navegación', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] }));
  function guard(fn: typeof authGuard) {
    return TestBed.runInInjectionContext(() => fn({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
  }
  function login() {
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/login').flush({ accessToken: 'token', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
  }
  it('sin sesión redirige recursos privados al acceso', () => {
    expect(TestBed.inject(Router).serializeUrl(guard(authGuard) as UrlTree)).toBe('/iniciar-sesion');
  });
  it('sin sesión permite registro e inicio de sesión', () => expect(guard(guestGuard)).toBe(true));
  it('con sesión permite el panel', () => { login(); expect(guard(authGuard)).toBe(true); });
  it('con sesión redirige las rutas públicas al panel', () => {
    login();
    expect(TestBed.inject(Router).serializeUrl(guard(guestGuard) as UrlTree)).toBe('/panel');
  });
});
