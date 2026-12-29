import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Observable } from 'rxjs';
import { AuthService } from '../../Services/auth.service';
import { CategoriasService } from '../../Services/categorias.service';

describe('HU-08: escrituras de CategoriasService con identidad simulada', () => {
  let api: CategoriasService; let http: HttpTestingController; let token: string | null;
  const item = { id: 'id', name: 'Viajes', type: 2, isArchived: false };
  beforeEach(() => {
    token = 'token-a'; TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { obtenerToken: () => token } }] });
    api = TestBed.inject(CategoriasService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  function write(operation: string): Observable<unknown> {
    if (operation === 'crear') return api.crear({ name: 'Viajes', type: 2 });
    if (operation === 'renombrar') return api.renombrar('id', { name: 'Viajes' });
    return api.archivar('id');
  }
  function request() { return http.expectOne(r => r.url.startsWith('/api/categorias') && r.method !== 'GET'); }
  it('POST solo envía nombre recortado y tipo, ignorando propiedades extra', () => {
    api.crear({ name: '  Viajes  ', type: 2, ...{ userId: 'otro', isArchived: true } }).subscribe();
    const req = request(); expect(req.request.method).toBe('POST'); expect(req.request.body).toEqual({ name: 'Viajes', type: 2 }); req.flush(item);
    expect(api.cambios()).toBe(1);
  });
  it('PUT codifica ID y solo envía nombre', () => {
    api.renombrar('id/?userId=otro', { name: ' Viajes ', ...{ type: 1, userId: 'otro' } }).subscribe();
    const req = request(); expect(req.request.method).toBe('PUT'); expect(req.request.url).toBe('/api/categorias/' + encodeURIComponent('id/?userId=otro')); expect(req.request.body).toEqual({ name: 'Viajes' }); req.flush(item);
    expect(api.cambios()).toBe(1);
  });
  it('PATCH de archivo no envía campos y notifica solo al confirmar', () => {
    api.archivar('id').subscribe(); const req = request(); expect(req.request.method).toBe('PATCH'); expect(req.request.url).toBe('/api/categorias/id/archivar'); expect(req.request.body).toBeNull(); expect(api.cambios()).toBe(0);
    req.flush(null, { status: 204, statusText: 'No Content' }); expect(api.cambios()).toBe(1);
  });
  it.each(['crear', 'renombrar', 'archivar'])('sin sesión no ejecuta %s', operation => {
    token = null; const error = vi.fn(); write(operation).subscribe({ error }); expect(error).toHaveBeenCalledOnce(); http.expectNone(() => true);
  });
  it.each(['crear', 'renombrar', 'archivar'])('un error de %s conserva revisión y se propaga', operation => {
    const error = vi.fn(); write(operation).subscribe({ error }); request().flush({}, { status: operation === 'archivar' ? 404 : 409, statusText: 'Error' }); expect(error).toHaveBeenCalledOnce(); expect(api.cambios()).toBe(0);
  });
  it.each(['crear', 'renombrar', 'archivar'])('descarta el éxito de %s si cambia la sesión', operation => {
    const next = vi.fn(); write(operation).subscribe(next); const req = request(); token = 'token-b'; req.flush(operation === 'archivar' ? null : item); expect(next).not.toHaveBeenCalled(); expect(api.cambios()).toBe(0);
  });
  it('descarta errores tardíos sin alterar una sesión posterior', () => {
    const error = vi.fn(); api.crear({ name: 'Viajes', type: 2 }).subscribe({ error }); const req = request(); token = 'token-b'; req.flush({}, { status: 409, statusText: 'Conflict' }); expect(error).not.toHaveBeenCalled();
  });
  it('cada suscripción produce una operación nueva sin caché', () => {
    const operation = api.crear({ name: 'Viajes', type: 2 }); http.expectNone(() => true);
    for (let i = 1; i <= 2; i++) { operation.subscribe(); request().flush(item); expect(api.cambios()).toBe(i); }
  });
});
