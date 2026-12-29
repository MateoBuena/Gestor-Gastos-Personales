import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { CategoriasService } from '../../Services/categorias.service';

// Integra los servicios y el interceptor reales; solo el transporte HTTP está sustituido.
describe('HU-03: integración de categorías y privacidad de sesión', () => {
  let auth: AuthService;
  let service: CategoriasService;
  let http: HttpTestingController;
  const item = { id: 'categoria-a', name: 'Categoría privada A', type: 1, isArchived: false };
  function login(id = 'a', token = 'token-a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: token, expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(CategoriasService);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    login();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  it('consulta con el JWT actual sin enviar un identificador de propietario', () => {
    const next = vi.fn();
    service.obtenerTodas().subscribe(next);
    const req = http.expectOne('/api/categorias');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    expect(req.request.body).toBeNull();
    expect(req.request.params.keys()).toEqual([]);
    req.flush([item]);
    expect(next).toHaveBeenCalledWith([item]);
  });

  it.each([
    [403, 'No tenés permiso para realizar esta acción.'],
    [404, 'El recurso solicitado no está disponible.'],
  ])('un HTTP %s se puede presentar de forma comprensible y conserva la sesión', (status, expected) => {
    const error = vi.fn();
    service.obtenerPorId('categoria-ajena').subscribe({ error });
    http.expectOne('/api/categorias/categoria-ajena').flush({ detail: 'datos privados del propietario' }, { status, statusText: 'Error' });
    expect(mensajeErrorApi(error.mock.calls[0][0])).toBe(expected);
    expect(auth.obtenerToken()).toBe('token-a');
    expect(auth.usuario()?.id).toBe('a');
  });

  it('un 401 exige acceso nuevamente y elimina la identidad', () => {
    const error = vi.fn();
    service.obtenerTodas().subscribe({ error });
    http.expectOne('/api/categorias').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(error).toHaveBeenCalledOnce();
    expect(auth.obtenerToken()).toBeNull();
    expect(auth.usuario()).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/iniciar-sesion'], { replaceUrl: true, queryParams: { sesion: 'expirada' } });
  });

  it('cerrar sesión impide entregar categorías que estaban pendientes', () => {
    const next = vi.fn();
    service.obtenerTodas().subscribe(next);
    const req = http.expectOne('/api/categorias');
    auth.cerrarSesion();
    req.flush([item]);
    expect(next).not.toHaveBeenCalled();
    expect(auth.usuario()).toBeNull();
  });

  it.each([['b', 'token-b'], ['a', 'token-renovado']])('otra sesión de %s no recibe respuestas anteriores', (id, token) => {
    const oldNext = vi.fn();
    service.obtenerPorId(item.id).subscribe(oldNext);
    const old = http.expectOne('/api/categorias/' + item.id);
    login(id, token);
    old.flush(item);
    expect(oldNext).not.toHaveBeenCalled();
    const next = vi.fn();
    service.obtenerTodas().subscribe(next);
    const req = http.expectOne('/api/categorias');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(next).not.toHaveBeenCalled();
    req.flush([]);
    expect(next).toHaveBeenCalledWith([]);
    expect(auth.usuario()?.id).toBe(id);
  });

  it('la identidad se captura al suscribirse, aunque el observable se haya creado con otra sesión', () => {
    const deferred = service.obtenerTodas();
    login('b', 'token-b');
    const next = vi.fn();
    deferred.subscribe(next);
    const req = http.expectOne('/api/categorias');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-b');
    req.flush([]);
    expect(next).toHaveBeenCalledWith([]);
  });

  it('un 401 de una petición anterior no cierra la sesión nueva', () => {
    service.obtenerTodas().subscribe({ error: () => {} });
    const old = http.expectOne('/api/categorias');
    login('b', 'token-b');
    old.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.obtenerToken()).toBe('token-b');
    expect(auth.usuario()?.id).toBe('b');
  });
});
