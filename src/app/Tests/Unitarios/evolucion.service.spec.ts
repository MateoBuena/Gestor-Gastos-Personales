import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { EvolucionService } from '../../Services/evolucion.service';

describe('HU-12: EvolucionService con sesión simulada', () => {
  let service: EvolucionService; let http: HttpTestingController; let token: string | null;
  const period = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-03' };
  beforeEach(() => {
    token = 'token-a';
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    service = TestBed.inject(EvolucionService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('consulta las dos fechas sin propietario, paginación ni otros filtros', () => {
    service.consultar(period).subscribe(); const req = http.expectOne(r => r.url === '/api/evolucion');
    expect(req.request.method).toBe('GET'); expect(req.request.body).toBeNull(); expect(req.request.responseType).toBe('text');
    expect(req.request.params.keys().sort()).toEqual(['fechaDesde', 'fechaHasta']);
    expect(req.request.params.get('fechaDesde')).toBe(period.fechaDesde); expect(req.request.params.get('fechaHasta')).toBe(period.fechaHasta); req.flush('{}');
  });
  it('lee importes de cada punto con precisión exacta y mantiene fechas, ceros y conteo', () => {
    const next = vi.fn(); service.consultar(period).subscribe(next);
    http.expectOne(r => r.url === '/api/evolucion').flush('{"fechaDesde":"2000-01-01","fechaHasta":"2000-01-03","puntos":[{"fecha":"2000-01-01","ingresosArs":19999999999999999.98,"egresosArs":0.01},{"fecha":"2000-01-02","ingresosArs":0,"egresosArs":0}],"totalMovimientos":3}');
    expect(next.mock.calls[0][0]).toEqual({ ...period, puntos: [
      { fecha: '2000-01-01', ingresosArs: '19999999999999999.98', egresosArs: '0.01' },
      { fecha: '2000-01-02', ingresosArs: '0', egresosArs: '0' },
    ], totalMovimientos: 3 });
  });
  it('sin sesión no consulta', () => {
    token = null; const error = vi.fn(); service.consultar(period).subscribe({ error });
    expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it('captura sesión al suscribirse y no cachea datos de una suscripción anterior', () => {
    token = null; const operation = service.consultar(period); token = 'token-b';
    for (const count of [0, 3]) {
      const next = vi.fn(); operation.subscribe(next);
      http.expectOne(r => r.url === '/api/evolucion').flush(`{"puntos":[],"totalMovimientos":${count}}`);
      expect(next.mock.calls[0][0].totalMovimientos).toBe(count);
    }
  });
  it.each([400, 401, 403, 500])('propaga HTTP %s sin simular período vacío', status => {
    const next = vi.fn(); const error = vi.fn(); service.consultar(period).subscribe({ next, error });
    http.expectOne(r => r.url === '/api/evolucion').flush('{}', { status, statusText: 'Error' });
    expect(next).not.toHaveBeenCalled(); expect(error.mock.calls[0][0].status).toBe(status);
  });
  it('red y JSON malformado producen errores', () => {
    for (const network of [true, false]) {
      const next = vi.fn(); const error = vi.fn(); service.consultar(period).subscribe({ next, error });
      const req = http.expectOne(r => r.url === '/api/evolucion');
      if (network) req.error(new ProgressEvent('error')); else req.flush('JSON inválido');
      expect(next).not.toHaveBeenCalled(); expect(error).toHaveBeenCalledOnce();
    }
  });
  it.each([false, true])('descarta respuesta de otra sesión (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); service.consultar(period).subscribe({ next, error });
    const req = http.expectOne(r => r.url === '/api/evolucion'); token = 'token-b';
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"puntos":[],"totalMovimientos":777}');
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });
});
