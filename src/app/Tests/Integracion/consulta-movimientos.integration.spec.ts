import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { MovimientosService } from '../../Services/movimientos.service';

describe('HU-05: integración de consultas, JWT y precisión financiera', () => {
  let http: HttpTestingController; let auth: AuthService; let service: MovimientosService;
  const query = { pagina: 2, tamanioPagina: 10, fechaDesde: '2026-12-01', fechaHasta: '2026-12-31', type: 2 as const, categoryId: '11111111-1111-1111-1111-111111111111' };
  function login(id = 'a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService); service = TestBed.inject(MovimientosService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true); login();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });
  it('envía todos los filtros y el JWT sin propietario ni cuerpo', () => {
    service.consultar(query).subscribe(); const req = http.expectOne(r => r.url === '/api/movimientos');
    expect(req.request.method).toBe('GET'); expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    expect(req.request.params.keys().sort()).toEqual(['categoryId', 'fechaDesde', 'fechaHasta', 'pagina', 'tamanioPagina', 'type']);
    for (const [key, value] of Object.entries(query)) expect(req.request.params.get(key)).toBe(String(value));
    expect(req.request.body).toBeNull(); req.flush('{"registros":[]}');
  });
  it('omite filtros ausentes y conserva totales y campos numéricos exactos', () => {
    const next = vi.fn(); service.consultar({ pagina: 1, tamanioPagina: 20 }).subscribe(next);
    const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.keys().sort()).toEqual(['pagina', 'tamanioPagina']);
    req.flush('{"registros":[{"importeOriginal":100,"importeArs":50000,"cotizacionAplicada":500,"moneda":3}],"totalRegistros":30,"totalPaginas":2,"totalArs":9999999999999999.99,"ingresosArs":0.01,"egresosArs":9999999999999999.99,"resultadoArs":-9999999999999999.98}');
    const data = next.mock.calls[0][0]; expect(data.totalArs).toBe('9999999999999999.99'); expect(data.resultadoArs).toBe('-9999999999999999.98');
    expect(data.totalRegistros).toBe(30); expect(data.registros[0].importeOriginal).toBe('100'); expect(data.registros[0].moneda).toBe(3);
    expect(service.cambios()).toBe(0);
  });
  it('codifica el ID del detalle y conserva la conversión histórica', () => {
    const id = 'movimiento/?UserId=ajeno'; const next = vi.fn(); service.obtenerPorId(id).subscribe(next);
    const req = http.expectOne('/api/movimientos/' + encodeURIComponent(id));
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); req.flush('{"importeOriginal":100,"importeArs":50000,"cotizacionAplicada":500}');
    expect(next.mock.calls[0][0].cotizacionAplicada).toBe('500'); http.expectNone(r => r.url === '/api/cotizaciones');
  });
  it.each([false, true])('sin sesión no realiza HTTP (detalle: %s)', detail => {
    auth.cerrarSesion(); const error = vi.fn();
    if (detail) service.obtenerPorId('id').subscribe({ error }); else service.consultar(query).subscribe({ error });
    expect(error).toHaveBeenCalledOnce(); http.expectNone(r => r.url.startsWith('/api/movimientos'));
  });
  it.each([400, 403, 404, 500])('propaga HTTP %s de la sesión actual', status => {
    const error = vi.fn(); service.consultar(query).subscribe({ error });
    http.expectOne(r => r.url === '/api/movimientos').flush('{}', { status, statusText: 'Error' });
    expect(error).toHaveBeenCalledOnce(); expect(service.cambios()).toBe(0);
  });
  it.each([false, true])('descarta respuestas de una sesión anterior (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); service.consultar(query).subscribe({ next, error });
    const req = http.expectOne(r => r.url === '/api/movimientos'); login('b');
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"registros":[{"id":"privado-a"}]}');
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled(); expect(auth.usuario()?.id).toBe('b');
  });
  it('cada suscripción vuelve a consultar y usa la sesión vigente', () => {
    const observable = service.consultar(query); login('b');
    for (let i = 0; i < 2; i++) { observable.subscribe(); const req = http.expectOne(r => r.url === '/api/movimientos');
      expect(req.request.headers.get('Authorization')).toBe('Bearer token-b'); req.flush('{"registros":[]}'); }
  });
});
