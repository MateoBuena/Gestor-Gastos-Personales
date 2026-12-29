import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';

describe('HU-02/HU-03: interceptor HTTP', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let auth: AuthService;
  function login(token = 'token-a') {
    auth.iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: token, expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: token, email: 'a@example.com' } });
  }
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  it('adjunta Bearer a los recursos privados de la API', () => {
    login();
    client.get('/api/auth/me').subscribe();
    const req = http.expectOne('/api/auth/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    req.flush({ id: 'token-a', email: 'a@example.com' });
  });

  it.each(['/api/auth/login?x=1', '/api/auth/register', 'https://tercero.example/api/datos', '/assets/config.json'])('no filtra el token a %s', (url) => {
    login();
    client.get(url).subscribe();
    const req = http.expectOne(url);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('permite solicitar sin token y propaga el 401', () => {
    const error = vi.fn();
    client.get('/api/auth/me').subscribe({ error });
    const req = http.expectOne('/api/auth/me');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(error).toHaveBeenCalled();
  });

  it('un 401 de la sesión actual limpia token y usuario', () => {
    login();
    client.get('/api/auth/me').subscribe({ error: () => {} });
    http.expectOne('/api/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
  });

  it('un 401 tardío no cierra una sesión nueva', () => {
    login();
    client.get('/api/auth/me').subscribe({ error: () => {} });
    const old = http.expectOne('/api/auth/me');
    login('token-b');
    old.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.obtenerToken()).toBe('token-b');
  });

  it.each([403, 500])('un error %s no cierra la sesión', (status) => {
    login();
    client.get('/api/auth/me').subscribe({ error: () => {} });
    http.expectOne('/api/auth/me').flush({}, { status, statusText: 'Error' });
    expect(auth.obtenerToken()).toBe('token-a');
  });
});
