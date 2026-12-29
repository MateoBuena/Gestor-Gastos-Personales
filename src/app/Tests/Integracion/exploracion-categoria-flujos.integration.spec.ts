import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { PeriodoService } from '../../Services/periodo.service';

vi.mock('chart.js/auto', () => ({ default: class { destroy() {} } }));

describe('HU-14: recorrido informe → listado → edición/eliminación con router real', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController; let type: 1 | 2;
  let dialogDescriptor: PropertyDescriptor | undefined;
  const category = '11111111-1111-1111-1111-111111111111';
  const otherCategory = '22222222-2222-2222-2222-222222222222';
  const categories = () => [{ id: category, name: 'Histórica', type, isArchived: true }, { id: otherCategory, name: 'Otra', type, isArchived: false }];
  const row = (index = 0) => ({ id: `m${index}`, type, categoryId: category, categoryName: 'Histórica', fecha: '2000-01-01', descripcion: `Movimiento ${index}`, importeOriginal: 100, moneda: 1, importeArs: 100,
    cotizacionAplicada: null, fechaActualizacionFuenteUtc: null, convertidoEnUtc: null, createdAtUtc: '2026-12-15T12:00:00Z', updatedAtUtc: '2026-12-15T12:00:00Z' });
  beforeEach(async () => {
    type = 2;
    dialogDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    // jsdom no implementa showModal; la lógica y los eventos del diálogo son reales.
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([{ path: 'origen', component: TotalesCategorias }, ...routes]), PeriodoService] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    TestBed.inject(PeriodoService).establecer({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-03' });
    harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/origen?pagina=9&tamanioPagina=5&categoryId=anterior');
  });
  afterEach(() => {
    harness.fixture.destroy(); http.verify();
    if (dialogDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', dialogDescriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  });
  function root(): HTMLElement { return harness.routeNativeElement!; }
  async function source(selectedType: 1 | 2 = 2) {
    type = selectedType;
    if (type === 1) {
      http.expectOne(r => r.url === '/api/informes/categorias');
      const select = root().querySelector('select')!; select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); harness.detectChanges();
    }
    const report = http.expectOne(r => r.url === '/api/informes/categorias');
    report.flush(JSON.stringify({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-03', type, totalArs: 3500, categorias: [{ categoryId: category, categoryName: 'Histórica', isArchived: true, totalArs: 3500, porcentaje: 100 }] }));
    harness.detectChanges(); await harness.fixture.whenStable();
    root().querySelector<HTMLButtonElement>('.enlace-categoria')!.click(); await harness.fixture.whenStable(); harness.detectChanges();
    http.expectOne('/api/categorias').flush(categories());
    return http.expectOne(r => r.url === '/api/movimientos');
  }
  function page(number = 1, total = 3500, count = 35, description?: string) {
    const length = count === 0 ? 0 : number === 1 ? Math.min(20, count) : Math.max(0, count - 20);
    return { registros: Array.from({ length }, (_, i) => ({ ...row((number - 1) * 20 + i), ...(description ? { descripcion: description } : {}) })), pagina: number, tamanioPagina: 20, totalRegistros: count, totalPaginas: Math.ceil(count / 20), totalArs: total, ingresosArs: type === 1 ? total : 0, egresosArs: type === 2 ? total : 0, resultadoArs: type === 1 ? total : -total };
  }
  function assertFilters() {
    const query = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams;
    expect(query).toMatchObject({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-03', type: String(type), categoryId: category, tamanioPagina: '20' });
    expect(root().querySelector<HTMLInputElement>('#fechaDesde')!.value).toBe('2000-01-01'); expect(root().querySelector<HTMLInputElement>('#fechaHasta')!.value).toBe('2000-01-03');
    expect(root().querySelector<HTMLSelectElement>('#categoria')!.value).toBe(category);
    expect(root().querySelector<HTMLSelectElement>('#tipo')!.selectedOptions[0].textContent).toContain(type === 1 ? 'Ingreso' : 'Egreso');
  }
  it.each([1, 2] as const)('seleccionar tipo %s desde tabla abre el listado y restaura filtros visibles con total igual al informe', async selectedType => {
    const req = await source(selectedType);
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); expect(req.request.params.get('categoryId')).toBe(category); expect(req.request.params.get('type')).toBe(String(type)); expect(req.request.params.get('pagina')).toBe('1'); expect(req.request.params.get('tamanioPagina')).toBe('20');
    req.flush(JSON.stringify(page())); harness.detectChanges(); assertFilters();
    expect(root().querySelectorAll('tbody tr')).toHaveLength(20); expect(root().querySelector('.total-categoria')!.textContent).toContain('ARS 3.500,00'); expect(root().querySelector('tbody')!.textContent).toContain('Archivada');
  });
  it('segunda página mantiene categoría/tipo/período y el total del conjunto, no la suma de sus 15 filas', async () => {
    (await source()).flush(JSON.stringify(page())); harness.detectChanges();
    Array.from(root().querySelectorAll('button')).find(button => button.textContent!.trim() === 'Siguiente')!.click(); await harness.fixture.whenStable();
    const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.get('pagina')).toBe('2'); expect(req.request.params.get('categoryId')).toBe(category);
    req.flush(JSON.stringify(page(2))); harness.detectChanges(); assertFilters(); expect(root().querySelectorAll('tbody tr')).toHaveLength(15); expect(root().querySelector('.total-categoria')!.textContent).toContain('ARS 3.500,00');
  });
  it('Editar conserva filtros, permite categoría archivada actual y vuelve al listado actualizado', async () => {
    (await source()).flush(JSON.stringify(page())); harness.detectChanges();
    root().querySelector<HTMLAnchorElement>('a[href*="/m0/editar"]')!.click(); await harness.fixture.whenStable();
    http.expectOne('/api/categorias').flush(categories()); http.expectOne('/api/movimientos/m0').flush(JSON.stringify(row())); harness.detectChanges();
    expect(root().querySelector<HTMLSelectElement>('#categoria')!.value).toBe(category); expect(root().querySelector('#categoria')!.textContent).toContain('archivada actual');
    const description = root().querySelector<HTMLTextAreaElement>('#descripcion')!; description.value = 'Corregida desde categoría'; description.dispatchEvent(new Event('input', { bubbles: true })); harness.detectChanges();
    root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); harness.detectChanges();
    const put = http.expectOne('/api/movimientos/m0'); expect(put.request.method).toBe('PUT'); expect(JSON.parse(put.request.body).categoryId).toBe(category);
    put.flush(JSON.stringify({ ...row(), descripcion: description.value })); harness.detectChanges();
    root().querySelector<HTMLAnchorElement>('a[href^="/movimientos?"]')!.click(); await harness.fixture.whenStable();
    http.expectOne('/api/categorias').flush(categories()); const list = http.expectOne(r => r.url === '/api/movimientos'); expect(list.request.params.get('categoryId')).toBe(category);
    list.flush(JSON.stringify(page(1, 3500, 35, 'Corregida desde categoría'))); harness.detectChanges(); assertFilters(); expect(root().querySelector('tbody')!.textContent).toContain('Corregida desde categoría');
  });
  it('Eliminar pide confirmación, envía DELETE y recarga manteniendo filtros con total actualizado', async () => {
    (await source()).flush(JSON.stringify(page())); harness.detectChanges(); root().querySelector<HTMLButtonElement>('.botonEliminar')!.click(); harness.detectChanges(); await harness.fixture.whenStable();
    expect(root().querySelector('dialog')).not.toBeNull(); http.expectNone(r => r.method === 'DELETE');
    root().querySelector<HTMLButtonElement>('dialog .peligro')!.click(); harness.detectChanges(); const remove = http.expectOne('/api/movimientos/m0'); expect(remove.request.method).toBe('DELETE'); remove.flush(null); harness.detectChanges();
    const reload = http.expectOne(r => r.url === '/api/movimientos'); expect(reload.request.params.get('categoryId')).toBe(category); reload.flush(JSON.stringify(page(1, 3400, 34))); harness.detectChanges(); assertFilters();
    expect(root().querySelector('.total-categoria')!.textContent).toContain('ARS 3.400,00'); expect(root().textContent).toContain('Movimiento eliminado correctamente');
  });
  it('categoría propia sin movimientos muestra total cero y conserva filtros', async () => {
    (await source()).flush(JSON.stringify(page(1, 0, 0))); harness.detectChanges(); assertFilters(); expect(root().querySelector('.total-categoria')!.textContent).toContain('ARS 0,00'); expect(root().textContent).toContain('No hay movimientos que coincidan');
  });
  it.each([404, 500])('HTTP %s al explorar categoría muestra error sin movimientos ni totales inventados', async status => {
    (await source()).flush('{"detail":"información privada"}', { status, statusText: 'Error' }); harness.detectChanges();
    expect(root().querySelector('[role="alert"]')).not.toBeNull(); expect(root().querySelector('tbody')).toBeNull(); expect(root().querySelector('.total-categoria')).toBeNull(); expect(root().textContent).not.toContain('información privada');
  });
});
