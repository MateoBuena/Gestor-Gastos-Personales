import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';

describe('HU-03: integración del perfil y cambios de cuenta', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  function login(id = 'a', token = 'token-a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: token, expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  it('no consulta un perfil sin sesión', () => {
    const error = vi.fn();
    auth.obtenerPerfil().subscribe({ error });
    expect(error).toHaveBeenCalledOnce();
    http.expectNone('/api/auth/me');
  });

  it('el perfil solo envía el JWT y no un propietario elegido por el cliente', () => {
    login();
    auth.obtenerPerfil().subscribe();
    const req = http.expectOne('/api/auth/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    expect(req.request.params.keys()).toEqual([]);
    expect(req.request.body).toBeNull();
    req.flush({ id: 'a', email: 'actualizado@example.com' });
    expect(auth.usuario()?.email).toBe('actualizado@example.com');
  });

  it('una respuesta tardía del perfil A no se entrega al usuario B', () => {
    login();
    const next = vi.fn();
    auth.obtenerPerfil().subscribe(next);
    const old = http.expectOne('/api/auth/me');
    login('b', 'token-b');
    old.flush({ id: 'a', email: 'privado-a@example.com' });
    expect(next).not.toHaveBeenCalled();
    expect(auth.usuario()).toEqual({ id: 'b', email: 'b@example.com' });
    expect(auth.obtenerToken()).toBe('token-b');
  });

  it('un perfil inválido de una sesión anterior no cierra la sesión actual', () => {
    login();
    const next = vi.fn();
    const error = vi.fn();
    auth.obtenerPerfil().subscribe({ next, error });
    const old = http.expectOne('/api/auth/me');
    login('b', 'token-b');
    old.flush({ id: 'otra-persona', email: 'privado@example.com' });
    expect(next).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(auth.obtenerToken()).toBe('token-b');
  });

  it('el observable de perfil usa la cuenta activa al suscribirse', () => {
    login();
    const deferred = auth.obtenerPerfil();
    login('b', 'token-b');
    const next = vi.fn();
    deferred.subscribe(next);
    const req = http.expectOne('/api/auth/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-b');
    req.flush({ id: 'b', email: 'actualizado-b@example.com' });
    expect(next).toHaveBeenCalledWith({ id: 'b', email: 'actualizado-b@example.com' });
    expect(auth.usuario()?.id).toBe('b');
  });

  it('consultas simultáneas del mismo token siguen siendo válidas al actualizar la señal', () => {
    login();
    const first = vi.fn();
    const second = vi.fn();
    auth.obtenerPerfil().subscribe(first);
    auth.obtenerPerfil().subscribe(second);
    const requests = http.match('/api/auth/me');
    expect(requests).toHaveLength(2);
    requests[0].flush({ id: 'a', email: 'primero@example.com' });
    requests[1].flush({ id: 'a', email: 'segundo@example.com' });
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(auth.usuario()?.email).toBe('segundo@example.com');
  });

  it.each([null, { id: 'b', email: 'b@example.com' }, { id: 'a', email: '' }])('un perfil actual inválido limpia la sesión: %j', (body) => {
    login();
    const next = vi.fn();
    const error = vi.fn();
    auth.obtenerPerfil().subscribe({ next, error });
    http.expectOne('/api/auth/me').flush(body);
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledOnce();
    expect(auth.usuario()).toBeNull();
    expect(auth.obtenerToken()).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/iniciar-sesion'], { replaceUrl: true, queryParams: { sesion: 'expirada' } });
  });
});
