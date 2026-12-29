import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { ResumenService } from '../../Services/resumen.service';

describe('HU-11: ResumenService con sesión simulada', () => {
  let service: ResumenService; let http: HttpTestingController; let token: string | null;
  const period = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' };
  beforeEach(() => {
    token = 'token-a';
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    service = TestBed.inject(ResumenService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('consulta solo fechas inclusivas sin propietario, paginación ni otros filtros', () => {
    service.consultar(period).subscribe(); const req = http.expectOne(r => r.url === '/api/resumen');
    expect(req.request.method).toBe('GET'); expect(req.request.body).toBeNull(); expect(req.request.responseType).toBe('text');
    expect(req.request.params.keys().sort()).toEqual(['fechaDesde', 'fechaHasta']);
    expect(req.request.params.get('fechaDesde')).toBe(period.fechaDesde); expect(req.request.params.get('fechaHasta')).toBe(period.fechaHasta);
    req.flush('{}');
  });
  it('lee los tres totales exactos, incluidos negativos de magnitud superior al límite de cada fila', () => {
    const next = vi.fn(); service.consultar(period).subscribe(next);
    http.expectOne(r => r.url === '/api/resumen').flush('{"fechaDesde":"2000-01-01","fechaHasta":"2000-01-31","ingresosArs":0.01,"egresosArs":19999999999999999.99,"resultadoArs":-19999999999999999.98,"totalMovimientos":3}');
    expect(next.mock.calls[0][0]).toEqual({ ...period, ingresosArs: '0.01', egresosArs: '19999999999999999.99', resultadoArs: '-19999999999999999.98', totalMovimientos: 3 });
  });
  it('sin sesión no consulta', () => {
    token = null; const error = vi.fn(); service.consultar(period).subscribe({ error });
    expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it('captura sesión al suscribirse y no cachea el resumen', () => {
    token = null; const operation = service.consultar(period); token = 'token-b';
    for (const amount of [100, 200]) {
      const next = vi.fn(); operation.subscribe(next);
      http.expectOne(r => r.url === '/api/resumen').flush(`{"resultadoArs":${amount}}`);
      expect(next.mock.calls[0][0].resultadoArs).toBe(String(amount));
    }
  });
  it.each([400, 401, 403, 500])('propaga HTTP %s de la sesión actual sin resumen cero', status => {
    const next = vi.fn(); const error = vi.fn(); service.consultar(period).subscribe({ next, error });
    http.expectOne(r => r.url === '/api/resumen').flush('{}', { status, statusText: 'Error' });
    expect(next).not.toHaveBeenCalled(); expect(error.mock.calls[0][0].status).toBe(status);
  });
  it('propaga red y JSON malformado para mostrar error', () => {
    for (const network of [true, false]) {
      const next = vi.fn(); const error = vi.fn(); service.consultar(period).subscribe({ next, error });
      const req = http.expectOne(r => r.url === '/api/resumen');
      if (network) req.error(new ProgressEvent('error')); else req.flush('JSON inválido');
      expect(next).not.toHaveBeenCalled(); expect(error).toHaveBeenCalledOnce();
    }
  });
  it.each([false, true])('descarta respuestas de otra sesión (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); service.consultar(period).subscribe({ next, error });
    const req = http.expectOne(r => r.url === '/api/resumen'); token = 'token-b';
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"resultadoArs":777}');
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });
});
