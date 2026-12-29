import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';

describe('HU-02/HU-03: sesión en memoria', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;
  const user = { id: 'usuario-a', email: 'a@example.com' };
  const response = (token = 'token-a', seconds = 3600) => ({ accessToken: token, expiresAtUtc: new Date(Date.now() + seconds * 1000).toISOString(), user });
  function login(body = response()) {
    auth.iniciarSesion({ email: user.email, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush(body);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => { http.verify(); TestBed.resetTestingModule(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('inicia sin sesión y conserva token y usuario al autenticar', () => {
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
    login();
    expect(auth.obtenerToken()).toBe('token-a');
    expect(auth.usuario()).toEqual(user);
  });

  it('no escribe en localStorage, sessionStorage ni cookies; una instancia nueva no recupera la sesión', () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    const cookie = vi.spyOn(document, 'cookie', 'set');
    login();
    expect(storage).not.toHaveBeenCalled();
    expect(cookie).not.toHaveBeenCalled();
    const fresh = TestBed.runInInjectionContext(() => new AuthService());
    expect(fresh.obtenerToken()).toBeNull();
    expect(fresh.usuario()).toBeNull();
    fresh.ngOnDestroy();
  });

  it('cerrar sesión elimina datos y redirige sin realizar peticiones', () => {
    login();
    auth.cerrarSesion();
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/iniciar-sesion'], { replaceUrl: true, queryParams: {} });
    http.expectNone(() => true);
  });

  it('vence al cumplirse una hora sin pedir renovación', () => {
    vi.useFakeTimers();
    login();
    vi.advanceTimersByTime(3_600_000);
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/iniciar-sesion'], { replaceUrl: true, queryParams: { sesion: 'expirada' } });
    http.expectNone(() => true);
  });

  it('comprueba vencimiento al usar el token aunque el temporizador no se ejecute', () => {
    vi.useFakeTimers();
    login();
    vi.setSystemTime(Date.now() + 3_600_000);
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
  });

  it.each([
    null,
    { ...response(), accessToken: '' },
    { ...response(), expiresAtUtc: 'invalida' },
    response('token', -1),
    { ...response(), user: { id: '', email: 'a@example.com' } },
  ])('rechaza una respuesta de autenticación inválida: %j', (body) => {
    const error = vi.fn();
    auth.iniciarSesion({ email: user.email, password: 'Clave1!' }).subscribe({ error });
    http.expectOne('/api/auth/login').flush(body);
    expect(error).toHaveBeenCalled();
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
  });

  it('una autenticación inválida también debe limpiar una sesión previa', () => {
    login();
    auth.iniciarSesion({ email: 'b@example.com', password: 'Clave1!' }).subscribe({ error: () => {} });
    http.expectOne('/api/auth/login').flush({ ...response(), accessToken: '' });
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
  });

  it('una respuesta tardía de perfil no recupera una sesión cerrada', () => {
    login();
    auth.obtenerPerfil().subscribe();
    const pending = http.expectOne('/api/auth/me');
    auth.cerrarSesion();
    pending.flush(user);
    expect(auth.usuario()).toBeNull();
  });

  it('rechaza un perfil de otro propietario', () => {
    login();
    const error = vi.fn();
    auth.obtenerPerfil().subscribe({ error });
    http.expectOne('/api/auth/me').flush({ id: 'usuario-b', email: 'b@example.com' });
    expect(error).toHaveBeenCalled();
    expect(auth.usuario()).toBeNull();
    expect(auth.obtenerToken()).toBeNull();
  });
});
