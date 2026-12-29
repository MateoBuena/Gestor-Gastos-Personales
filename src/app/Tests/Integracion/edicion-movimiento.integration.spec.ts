import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { routes } from '../../Configuracion/app.routes';
import { MovimientosService } from '../../Services/movimientos.service';

describe('HU-06: integración del formulario de edición, sesión y navegación', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController;
  const original = { id: 'm1', type: 1, categoryId: 'actual', categoryName: 'Sueldo histórico', fecha: '2020-01-01', descripcion: 'Original', importeOriginal: 100, moneda: 3,
    importeArs: 50000, cotizacionAplicada: 500, fechaActualizacionFuenteUtc: '2020-01-01T12:00:00Z', convertidoEnUtc: '2020-01-01T12:00:00Z', createdAtUtc: '2020-01-01T12:00:00Z', updatedAtUtc: '2020-01-01T12:00:00Z' };
  const categories = [
    { id: 'actual', name: 'Sueldo histórico', type: 1, isArchived: true },
    { id: 'activa', name: 'Otros ingresos', type: 1, isArchived: false },
    { id: 'otra-archivada', name: 'Otra archivada', type: 1, isArchived: true },
    { id: 'egreso', name: 'Alimentación', type: 2, isArchived: false },
  ];
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/movimientos/m1/editar?fechaHasta=2026-12-15&pagina=2&tamanioPagina=10');
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); TestBed.resetTestingModule(); vi.restoreAllMocks(); });
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function field(id: string): HTMLInputElement { return root().querySelector(`#${id}`)!; }
  function load() { http.expectOne('/api/categorias').flush(categories); http.expectOne('/api/movimientos/m1').flush(JSON.stringify(original)); harness.detectChanges(); }
  function input(id: string, value: string) { field(id).value = value; field(id).dispatchEvent(new Event('input', { bubbles: true })); harness.detectChanges(); }
  function select(id: string, value: string) {
    const el = root().querySelector(`#${id}`) as HTMLSelectElement;
    const option = Array.from(el.options).find(o => o.textContent?.trim() === value || o.value === value)!;
    el.value = option.value; el.dispatchEvent(new Event('change', { bubbles: true })); harness.detectChanges();
  }
  function submit() { root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); harness.detectChanges(); }
  function save(): HTMLButtonElement { return root().querySelector('button[type="submit"]')!; }
  async function click(text: string) {
    Array.from(root().querySelectorAll('button')).find(b => b.textContent?.trim() === text)!.click(); await harness.fixture.whenStable(); harness.detectChanges();
  }
  function put() { return http.expectOne(r => r.url === '/api/movimientos/m1' && r.method === 'PUT'); }

  it('carga el movimiento y precarga todos los campos sin consultar una cotización nueva', () => {
    expect(root().textContent).toContain('Cargando movimiento'); expect(save().disabled).toBe(true); load();
    expect(root().querySelector('h1')!.textContent).toContain('Editar movimiento'); expect(field('importe').value).toBe('100.00'); expect(field('fecha').value).toBe('2020-01-01');
    expect(field('descripcion').value).toBe('Original'); expect((root().querySelector('#categoria') as HTMLSelectElement).value).toBe('actual');
    expect(root().querySelector('#categoria')!.textContent).toContain('(archivada actual)'); expect(root().querySelector('#categoria')!.textContent).not.toContain('Otra archivada');
    expect(save().disabled).toBe(false); http.expectNone(r => r.url === '/api/cotizaciones');
  });
  it('la carga tardía de categorías conserva la categoría original archivada', () => {
    http.expectOne('/api/movimientos/m1').flush(JSON.stringify(original)); http.expectOne('/api/categorias').flush(categories); harness.detectChanges();
    expect((root().querySelector('#categoria') as HTMLSelectElement).value).toBe('actual'); expect(save().disabled).toBe(false);
  });
  it.each(['fecha', 'descripcion', 'categoria', 'tipo'])('cambiar %s guarda por PUT sin pedir estimación', kind => {
    load();
    if (kind === 'fecha') input('fecha', '2020-01-02');
    if (kind === 'descripcion') input('descripcion', 'Corregida');
    if (kind === 'categoria') select('categoria', 'activa');
    if (kind === 'tipo') { select('tipo', 'Egreso'); select('categoria', 'egreso'); }
    expect(save().disabled).toBe(false); submit(); const req = put();
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); expect(JSON.parse(req.request.body).importeOriginal).toBe(100);
    http.expectNone(r => r.url === '/api/cotizaciones'); req.flush(JSON.stringify({ ...original, ...JSON.parse(req.request.body), updatedAtUtc: '2026-12-16T12:00:00Z' })); harness.detectChanges();
    expect(root().querySelector('.confirmacion')!.textContent).toContain('Movimiento actualizado'); expect(TestBed.inject(MovimientosService).cambios()).toBe(1);
  });
  it.each([400, 404, 500, 503])('un HTTP %s conserva los datos introducidos y permite revisarlos', status => {
    load(); input('descripcion', 'No perder'); submit(); put().flush('{"detail":"secreto"}', { status, statusText: 'Error' }); harness.detectChanges();
    expect(field('descripcion').value).toBe('No perder'); expect(field('importe').value).toBe('100.00'); expect(field('descripcion').disabled).toBe(false);
    expect(root().querySelector('[role="alert"]')).not.toBeNull(); expect(root().textContent).not.toContain('secreto'); expect(TestBed.inject(MovimientosService).cambios()).toBe(0);
  });
  it('un 409 conserva cambios pero bloquea otro guardado hasta recargar', async () => {
    load(); input('descripcion', 'Mis cambios'); submit(); put().flush('{}', { status: 409, statusText: 'Conflict' }); harness.detectChanges();
    expect(field('descripcion').value).toBe('Mis cambios'); expect(save().disabled).toBe(true); submit(); http.expectNone(r => r.method === 'PUT');
    await click('Recargar versión actual y descartar los cambios del formulario');
    http.expectOne('/api/movimientos/m1').flush(JSON.stringify({ ...original, descripcion: 'Versión ganadora' })); harness.detectChanges();
    expect(field('descripcion').value).toBe('Versión ganadora'); expect(save().disabled).toBe(false);
  });
  it.each([404, 500])('un error %s al cargar informa y permite reintentar sin PUT', async status => {
    http.expectOne('/api/categorias').flush(categories); http.expectOne('/api/movimientos/m1').flush('{}', { status, statusText: 'Error' }); harness.detectChanges();
    expect(save().disabled).toBe(true); await click('Reintentar carga'); http.expectOne('/api/movimientos/m1').flush(JSON.stringify(original)); harness.detectChanges(); expect(save().disabled).toBe(false);
  });
  it.each(['0', '0.001', '-1'])('rechaza importe %s al editar antes de llamar a la API', value => {
    load(); input('importe', value); submit(); http.expectNone(r => r.method === 'PUT'); expect(save().disabled).toBe(true);
  });
  it('rechaza fecha futura sin enviar PUT', () => { load(); input('fecha', '2999-01-01'); submit(); http.expectNone(r => r.method === 'PUT'); });
  it('evita PUT duplicados y conserva el estado durante el guardado', () => {
    load(); input('descripcion', 'Corregida'); submit(); const req = put(); expect(field('descripcion').disabled).toBe(true); submit(); http.expectNone(r => r.method === 'PUT'); req.flush(JSON.stringify(original));
  });
  it('un error de red advierte que el guardado no se pudo confirmar y conserva valores', () => {
    load(); input('descripcion', 'No perder'); submit(); put().error(new ProgressEvent('error')); harness.detectChanges();
    expect(root().textContent).toContain('No se pudo confirmar'); expect(field('descripcion').value).toBe('No perder');
  });
  it('cambiar el importe pide estimación; una falla conserva datos y revertir restaura la conversión guardada', async () => {
    load(); vi.useFakeTimers(); input('importe', '101'); expect(save().disabled).toBe(true); await vi.advanceTimersByTimeAsync(350);
    http.expectOne(r => r.url === '/api/cotizaciones').flush('{}', { status: 503, statusText: 'Unavailable' }); harness.detectChanges();
    expect(field('importe').value).toBe('101'); expect(save().disabled).toBe(true); input('importe', '100'); expect(save().disabled).toBe(false);
    submit(); put().flush(JSON.stringify(original));
  });
  it.each(['importe', 'modalidad'])('cambiar %s usa la respuesta definitiva y la convierte en nueva base de comparación', async kind => {
    load(); vi.useFakeTimers(); if (kind === 'importe') input('importe', '101'); else select('moneda', 'USD — oficial');
    await vi.advanceTimersByTimeAsync(350); const amount = kind === 'importe' ? 101 : 100; const moneda = kind === 'importe' ? 3 : 2;
    http.expectOne(r => r.url === '/api/cotizaciones').flush(JSON.stringify({ importeOriginal: amount, moneda, importeArs: amount * 1000, cotizacionAplicada: 1000, fechaActualizacionFuenteUtc: '2026-12-10T12:00:00Z', convertidoEnUtc: '2026-12-16T12:00:00Z', esEstimacion: true }));
    harness.detectChanges(); submit(); const req = put(); expect(JSON.parse(req.request.body).cotizacionAplicada).toBeUndefined();
    req.flush(JSON.stringify({ ...original, importeOriginal: amount, moneda, importeArs: amount * 1500, cotizacionAplicada: 1500 })); harness.detectChanges();
    expect(root().querySelector('.confirmacion')!.textContent).toContain(kind === 'importe' ? '151.500,00' : '150.000,00');
    input('descripcion', 'Segundo cambio'); expect(save().disabled).toBe(false); submit(); http.expectNone(r => r.url === '/api/cotizaciones'); put().flush(JSON.stringify({ ...original, importeOriginal: amount, moneda, importeArs: amount * 1500, cotizacionAplicada: 1500, descripcion: 'Segundo cambio' }));
  });
  it('cambiar a ARS permite guardar sin estimación y muestra metadatos nulos', () => {
    load(); select('moneda', 'ARS'); input('importe', '123,45'); submit(); const req = put();
    expect(JSON.parse(req.request.body).moneda).toBe(1); http.expectNone(r => r.url === '/api/cotizaciones');
    req.flush(JSON.stringify({ ...original, moneda: 1, importeOriginal: 123.45, importeArs: 123.45, cotizacionAplicada: null, fechaActualizacionFuenteUtc: null, convertidoEnUtc: null })); harness.detectChanges();
    expect(root().querySelector('.confirmacion')!.textContent).toContain('123,45');
  });
  it('cambiar la ruta cancela el PUT y habilita el nuevo movimiento después de cargarlo', async () => {
    load(); submit(); const pending = put(); await harness.navigateByUrl('/movimientos/m2/editar'); expect(pending.cancelled).toBe(true);
    http.expectOne('/api/movimientos/m2').flush(JSON.stringify({ ...original, id: 'm2', descripcion: 'Nuevo destino' })); harness.detectChanges();
    expect(field('descripcion').value).toBe('Nuevo destino'); expect(field('descripcion').disabled).toBe(false); expect(save().disabled).toBe(false);
  });
  it('cambiar de ruta mientras carga cancela el detalle anterior y no lo precarga en otro movimiento', async () => {
    http.expectOne('/api/categorias').flush(categories); const pending = http.expectOne('/api/movimientos/m1');
    await harness.navigateByUrl('/movimientos/m2/editar'); expect(pending.cancelled).toBe(true);
    http.expectOne('/api/movimientos/m2').flush(JSON.stringify({ ...original, id: 'm2', descripcion: 'Solo m2' })); harness.detectChanges();
    expect(field('descripcion').value).toBe('Solo m2'); expect(save().disabled).toBe(false);
  });
  it('volver al listado conserva filtros y vuelve a consultar sus datos actualizados', async () => {
    load(); input('descripcion', 'Corregida'); submit(); put().flush(JSON.stringify({ ...original, descripcion: 'Corregida' })); harness.detectChanges();
    const link = root().querySelector('a[href^="/movimientos?"]') as HTMLAnchorElement; expect(link.getAttribute('href')).toContain('fechaHasta=2026-12-15'); link.click(); await harness.fixture.whenStable();
    http.expectOne('/api/categorias').flush(categories); const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.get('pagina')).toBe('2'); expect(req.request.params.get('fechaHasta')).toBe('2026-12-15');
    req.flush(JSON.stringify({ registros: [{ ...original, descripcion: 'Corregida' }], pagina: 2, tamanioPagina: 10, totalRegistros: 20, totalPaginas: 2, totalArs: 50000, ingresosArs: 50000, egresosArs: 0, resultadoArs: 50000 })); harness.detectChanges();
    expect(root().querySelector('tbody')!.textContent).toContain('Corregida');
    const edit = root().querySelector('a[href*="/m1/editar"]') as HTMLAnchorElement;
    expect(edit.getAttribute('href')).toContain('fechaHasta=2026-12-15'); expect(edit.getAttribute('href')).toContain('pagina=2');
    edit.click(); await harness.fixture.whenStable(); http.expectOne('/api/categorias').flush(categories);
    http.expectOne('/api/movimientos/m1').flush(JSON.stringify({ ...original, descripcion: 'Corregida' })); harness.detectChanges(); expect(field('descripcion').value).toBe('Corregida');
  });
});
