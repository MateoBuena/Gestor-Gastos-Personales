import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { InformeCategoriasService } from '../../Services/informe-categorias.service';
import { TipoMovimiento } from '../../Models/movimiento.models';

describe('HU-13: InformeCategoriasService con sesión simulada', () => {
  let api: InformeCategoriasService; let http: HttpTestingController; let token: string | null;
  const period = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-03' };
  beforeEach(() => {
    token = 'token-a';
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    api = TestBed.inject(InformeCategoriasService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it.each([1, 2])('GET tipo %s envía solo fechas y tipo sin propietario/categoría/página', type => {
    api.consultar(period, type as TipoMovimiento).subscribe(); const req = http.expectOne(r => r.url === '/api/informes/categorias');
    expect(req.request.method).toBe('GET'); expect(req.request.body).toBeNull(); expect(req.request.responseType).toBe('text');
    expect(req.request.params.keys().sort()).toEqual(['fechaDesde', 'fechaHasta', 'type']);
    expect(req.request.params.get('fechaDesde')).toBe(period.fechaDesde); expect(req.request.params.get('fechaHasta')).toBe(period.fechaHasta); expect(req.request.params.get('type')).toBe(String(type)); req.flush('{}');
  });
  it('conserva total, importes y porcentajes como decimales exactos con metadatos de categoría', () => {
    const next = vi.fn(); api.consultar(period, 2).subscribe(next);
    http.expectOne(r => r.url === '/api/informes/categorias').flush('{"fechaDesde":"2000-01-01","fechaHasta":"2000-01-03","type":2,"totalArs":19999999999999999.98,"categorias":[{"categoryId":"a","categoryName":"Histórica","isArchived":true,"totalArs":19999999999999999.98,"porcentaje":100.00}]}');
    expect(next.mock.calls[0][0]).toEqual({ ...period, type: 2, totalArs: '19999999999999999.98', categorias: [{ categoryId: 'a', categoryName: 'Histórica', isArchived: true, totalArs: '19999999999999999.98', porcentaje: '100.00' }] });
  });
  it('sin sesión no consulta', () => {
    token = null; const error = vi.fn(); api.consultar(period, 2).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it('captura sesión al suscribirse y no cachea respuestas', () => {
    token = null; const operation = api.consultar(period, 2); token = 'token-b';
    for (const value of [100, 200]) {
      const next = vi.fn(); operation.subscribe(next); http.expectOne(r => r.url === '/api/informes/categorias').flush(`{"totalArs":${value}}`);
      expect(next.mock.calls[0][0].totalArs).toBe(String(value));
    }
  });
  it.each([400, 401, 403, 500])('propaga HTTP %s sin simular informe vacío', status => {
    const next = vi.fn(); const error = vi.fn(); api.consultar(period, 2).subscribe({ next, error });
    http.expectOne(r => r.url === '/api/informes/categorias').flush('{}', { status, statusText: 'Error' });
    expect(next).not.toHaveBeenCalled(); expect(error.mock.calls[0][0].status).toBe(status);
  });
  it('red y JSON malformado producen errores', () => {
    for (const network of [true, false]) {
      const next = vi.fn(); const error = vi.fn(); api.consultar(period, 2).subscribe({ next, error }); const req = http.expectOne(r => r.url === '/api/informes/categorias');
      if (network) req.error(new ProgressEvent('error')); else req.flush('JSON inválido');
      expect(next).not.toHaveBeenCalled(); expect(error).toHaveBeenCalledOnce();
    }
  });
  it.each([false, true])('descarta respuestas de sesiones anteriores (error: %s)', fail => {
    const next = vi.fn(); const error = vi.fn(); api.consultar(period, 2).subscribe({ next, error }); const req = http.expectOne(r => r.url === '/api/informes/categorias'); token = 'token-b';
    if (fail) req.flush('{}', { status: 500, statusText: 'Error' }); else req.flush('{"totalArs":777}');
    expect(next).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });
});
