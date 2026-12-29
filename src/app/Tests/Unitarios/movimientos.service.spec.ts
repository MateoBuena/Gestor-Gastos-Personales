import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { CrearMovimientoRequest } from '../../Models/movimiento.models';
import { MovimientosService } from '../../Services/movimientos.service';

describe('HU-04: integración del servicio de creación con la sesión', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let service: MovimientosService;
  const data: CrearMovimientoRequest = { type: 1, importeOriginal: '9999999999999999,99', moneda: 1, categoryId: 'categoria-a', fecha: '2000-01-01', descripcion: null };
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
  it('envía JSON decimal exacto, fecha civil y JWT sin datos calculados ni propietario', () => {
    const next = vi.fn(); service.crear(data).subscribe(next);
    const req = http.expectOne('/api/movimientos');
    expect(req.request.method).toBe('POST'); expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    expect(req.request.headers.get('Content-Type')).toBe('application/json');
    expect(req.request.body).toContain('"importeOriginal":9999999999999999.99');
    const keys = Object.keys(JSON.parse(req.request.body));
    expect(keys.sort()).toEqual(['categoryId', 'descripcion', 'fecha', 'importeOriginal', 'moneda', 'type']);
    expect(JSON.parse(req.request.body).fecha).toBe('2000-01-01');
    req.flush('{"id":"m1","importeOriginal":9999999999999999.99,"importeArs":9999999999999999.99}');
    expect(next.mock.calls[0][0].importeArs).toBe('9999999999999999.99'); expect(service.cambios()).toBe(1);
  });
  it.each([400, 500, 503])('un error %s no invalida las vistas como si se hubiera guardado', status => {
    const error = vi.fn(); service.crear(data).subscribe({ error });
    http.expectOne('/api/movimientos').flush('{}', { status, statusText: 'Error' });
    expect(error).toHaveBeenCalledOnce(); expect(service.cambios()).toBe(0);
  });
  it('sin sesión no crea una petición', () => {
    auth.cerrarSesion(); const error = vi.fn(); service.crear(data).subscribe({ error });
    expect(error).toHaveBeenCalledOnce(); http.expectNone('/api/movimientos');
  });
  it('un importe inválido no llega al servidor', () => {
    const error = vi.fn(); service.crear({ ...data, importeOriginal: '0.001' }).subscribe({ error });
    expect(error).toHaveBeenCalledOnce(); http.expectNone('/api/movimientos');
  });
  it.each([true, false])('una sesión nueva descarta la respuesta anterior (éxito: %s)', success => {
    const next = vi.fn(); const error = vi.fn(); service.crear(data).subscribe({ next, error });
    const req = http.expectOne('/api/movimientos'); login('b');
    if (success) req.flush('{"id":"m1","importeArs":100}');
    else req.flush('{}', { status: 500, statusText: 'Error' });
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled(); expect(service.cambios()).toBe(0);
  });
  it('cada guardado correcto emite una nueva revisión sin reutilizar la respuesta', () => {
    const observable = service.crear(data);
    for (let i = 1; i <= 2; i++) {
      observable.subscribe(); http.expectOne('/api/movimientos').flush(`{"id":"m${i}","importeArs":100}`);
      expect(service.cambios()).toBe(i);
    }
  });
});
