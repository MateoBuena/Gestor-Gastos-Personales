import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { routes } from '../../Configuracion/app.routes';

describe('HU-05: integración del listado, filtros y navegación', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController;
  const category = '11111111-1111-1111-1111-111111111111';
  const categories = [{ id: category, name: 'Sueldo histórico', type: 1, isArchived: true }, { id: '22222222-2222-2222-2222-222222222222', name: 'Alimentación', type: 2, isArchived: false }];
  const row = { id: 'm1', type: 1, categoryId: category, categoryName: 'Sueldo histórico', fecha: '2026-12-01', descripcion: 'Ingreso histórico',
    importeOriginal: 100, moneda: 3, importeArs: 50000, cotizacionAplicada: 500, fechaActualizacionFuenteUtc: '2020-01-01T12:00:00Z', convertidoEnUtc: '2020-01-01T12:00:00Z', createdAtUtc: '2020-01-01T12:00:00Z', updatedAtUtc: '2020-01-01T12:00:00Z' };
  const page = (pagina = 1) => ({ registros: [row], pagina, tamanioPagina: 10, totalRegistros: 21, totalPaginas: 3, totalArs: 190000, ingresosArs: 150000, egresosArs: 40000, resultadoArs: 110000 });
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    harness = await RouterTestingHarness.create(); await harness.navigateByUrl('/movimientos?pagina=1&tamanioPagina=10');
  });
  afterEach(() => http.verify());
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function load() { http.expectOne('/api/categorias').flush(categories); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges(); }
  function field(id: string): HTMLInputElement { return root().querySelector(`#${id}`)!; }
  function input(id: string, value: string) { field(id).value = value; field(id).dispatchEvent(new Event('input', { bubbles: true })); harness.detectChanges(); }
  function select(id: string, index: number) { const el = root().querySelector(`#${id}`) as HTMLSelectElement; el.selectedIndex = index; el.dispatchEvent(new Event('change', { bubbles: true })); harness.detectChanges(); }
  async function click(text: string) { const button = Array.from(root().querySelectorAll('button')).find(b => b.textContent?.trim() === text)!;
    button.click(); await harness.fixture.whenStable(); harness.detectChanges(); }
  async function submit() { root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await harness.fixture.whenStable(); harness.detectChanges(); }

  it('muestra carga y presenta todos los campos y los totales de la respuesta completa', () => {
    expect(root().textContent).toContain('Cargando movimientos'); expect(root().querySelector('[aria-label="Resultados"]')?.getAttribute('aria-busy')).toBe('true');
    load(); const table = root().querySelector('tbody')!.textContent!;
    for (const value of ['01/12/2026', 'Ingreso', 'Sueldo histórico', 'Ingreso histórico', '50.000,00']) expect(table).toContain(value);
    // Se verifican ingresos, egresos y resultado sin sumar una tarjeta adicional.
    for (const total of ['150.000,00', '40.000,00', '110.000,00']) expect(root().querySelector('.totales')!.textContent).toContain(total); expect(root().textContent).toContain('21 movimientos encontrados');
    expect(root().textContent).toContain('no representa el capital global');
  });
  it('incluye categorías archivadas y despliega conversión guardada sin pedir cotización', () => {
    load(); expect(root().querySelector('#categoria')!.textContent).toContain('(archivada)');
    const details = root().querySelector('details')!; details.open = true;
    expect(details.textContent).toContain('100,00'); expect(details.textContent).toContain('USD — blue'); expect(details.textContent).toContain('500,00');
    expect(root().querySelector('tbody')!.textContent).toContain('Archivada'); http.expectNone(r => r.url === '/api/cotizaciones');
  });
  it('cambiar filtros bloquea la paginación y aplicar vuelve a la primera página', async () => {
    load(); await click('Siguiente'); const second = http.expectOne(r => r.url === '/api/movimientos'); expect(second.request.params.get('pagina')).toBe('2'); second.flush(JSON.stringify(page(2))); harness.detectChanges();
    input('fechaDesde', '2026-12-01'); input('fechaHasta', '2026-12-31'); select('tipo', 1); select('categoria', 1);
    expect(root().textContent).toContain('Hay cambios sin aplicar');
    expect(Array.from(root().querySelectorAll('.paginacion button')).every(b => (b as HTMLButtonElement).disabled)).toBe(true);
    await submit(); const req = http.expectOne(r => r.url === '/api/movimientos');
    expect(req.request.params.get('pagina')).toBe('1'); expect(req.request.params.get('type')).toBe('1'); expect(req.request.params.get('categoryId')).toBe(category);
    expect(req.request.params.get('fechaDesde')).toBe('2026-12-01'); req.flush(JSON.stringify(page())); harness.detectChanges();
    expect(TestBed.inject(Router).url).toContain('categoryId=' + category);
  });
  it('paginar conserva los filtros de la URL y los totales completos', async () => {
    load(); input('fechaDesde', '2026-12-01'); await submit(); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges();
    await click('Siguiente'); const req = http.expectOne(r => r.url === '/api/movimientos');
    expect(req.request.params.get('fechaDesde')).toBe('2026-12-01'); expect(req.request.params.get('pagina')).toBe('2');
    req.flush(JSON.stringify(page(2))); harness.detectChanges(); expect(root().textContent).toContain('Página 2 de 3');
    // Se verifican ingresos, egresos y resultado sin sumar una tarjeta adicional.
    for (const total of ['150.000,00', '40.000,00', '110.000,00']) expect(root().querySelector('.totales')!.textContent).toContain(total);
  });
  it('un intervalo invertido no consulta y muestra validación', async () => {
    load(); input('fechaDesde', '2026-12-02'); input('fechaHasta', '2026-12-01'); await submit();
    http.expectNone(r => r.url === '/api/movimientos'); expect(root().textContent).toContain('La fecha desde debe ser anterior o igual');
  });
  it('un rango futuro válido se puede consultar y muestra el estado vacío', async () => {
    load(); input('fechaDesde', '2050-01-01'); input('fechaHasta', '2050-12-31'); await submit();
    http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify({ ...page(), registros: [], totalRegistros: 0, totalPaginas: 0, totalArs: 0, ingresosArs: 0, egresosArs: 0, resultadoArs: 0 })); harness.detectChanges();
    expect(root().textContent).toContain('No hay movimientos que coincidan con los filtros'); expect(root().querySelector('.paginacion')).toBeNull();
  });
  it.each([400, 403, 500])('muestra HTTP %s sin datos internos y permite reintentar', async status => {
    http.expectOne('/api/categorias').flush(categories);
    http.expectOne(r => r.url === '/api/movimientos').flush('{"detail":"secreto del servidor"}', { status, statusText: 'Error' }); harness.detectChanges();
    expect(root().querySelector('[role="alert"]')).not.toBeNull(); expect(root().textContent).not.toContain('secreto del servidor');
    await click('Reintentar'); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges();
    expect(root().querySelector('tbody')).not.toBeNull();
  });
  it('los filtros inválidos de la URL no llegan a la API', async () => {
    load(); await harness.navigateByUrl('/movimientos?pagina=0');
    expect(root().textContent).toContain('Los filtros de la dirección no son válidos'); http.expectNone(r => r.url === '/api/movimientos');
  });
  it('limpiar elimina los filtros y restablece página 1 y tamaño 20', async () => {
    load(); input('fechaDesde', '2026-12-01'); await submit(); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges();
    await click('Limpiar filtros'); const req = http.expectOne(r => r.url === '/api/movimientos');
    expect(req.request.params.keys().sort()).toEqual(['pagina', 'tamanioPagina']); expect(req.request.params.get('pagina')).toBe('1'); expect(req.request.params.get('tamanioPagina')).toBe('20'); req.flush(JSON.stringify({ ...page(), tamanioPagina: 20 }));
  });
  it('ir a crear y volver conserva los filtros y la página en la URL', async () => {
    load(); input('fechaDesde', '2026-12-01'); await submit(); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges();
    const previous = TestBed.inject(Router).url; const link = root().querySelector('a[href^="/movimientos/nuevo"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toContain('fechaDesde=2026-12-01'); link.click(); await harness.fixture.whenStable();
    http.expectOne('/api/categorias').flush(categories); harness.detectChanges();
    const back = root().querySelector('a[href^="/movimientos?"]') as HTMLAnchorElement; expect(back).not.toBeNull(); back.click(); await harness.fixture.whenStable();
    http.expectOne('/api/categorias').flush(categories); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page()));
    expect(TestBed.inject(Router).url).toBe(previous); harness.detectChanges(); expect(field('fechaDesde').value).toBe('2026-12-01');
  });
  it('restaura desde una URL directa los filtros y el tamaño no estándar', async () => {
    load(); await harness.navigateByUrl(`/movimientos?fechaDesde=2026-12-01&fechaHasta=2026-12-31&type=1&categoryId=${category}&pagina=2&tamanioPagina=15`);
    const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.get('pagina')).toBe('2'); expect(req.request.params.get('tamanioPagina')).toBe('15');
    req.flush(JSON.stringify({ ...page(2), tamanioPagina: 15 })); harness.detectChanges();
    expect(field('fechaDesde').value).toBe('2026-12-01'); expect(field('fechaHasta').value).toBe('2026-12-31');
    expect((root().querySelector('#categoria') as HTMLSelectElement).value).toBe(category);
    expect(root().querySelector('#tamanioPagina')!.textContent).toContain('15');
  });
  it('una página fuera de rango corrige la URL y vuelve a consultar la última página válida', async () => {
    load(); await harness.navigateByUrl('/movimientos?pagina=99&tamanioPagina=10');
    http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify({ ...page(99), registros: [] }));
    await harness.fixture.whenStable(); harness.detectChanges();
    const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.get('pagina')).toBe('3');
    req.flush(JSON.stringify(page(3))); harness.detectChanges();
    expect(TestBed.inject(Router).url).toContain('pagina=3'); expect(root().textContent).toContain('Página 3 de 3');
  });
  it('un fallo de categorías permite mantener el listado y reintentar la carga', async () => {
    http.expectOne('/api/categorias').flush({}, { status: 500, statusText: 'Error' });
    http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges();
    expect(root().querySelector('tbody')).not.toBeNull(); await click('Reintentar categorías');
    http.expectOne('/api/categorias').flush(categories); harness.detectChanges();
    expect(root().querySelector('#categoria')!.textContent).toContain('(archivada)');
  });
  it('una URL nueva cancela la consulta anterior antes de entregar datos', async () => {
    http.expectOne('/api/categorias').flush(categories); const old = http.expectOne(r => r.url === '/api/movimientos');
    await harness.navigateByUrl('/movimientos?pagina=1&tamanioPagina=20&type=2'); expect(old.cancelled).toBe(true);
    const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.get('type')).toBe('2'); req.flush(JSON.stringify({ ...page(), tamanioPagina: 20 }));
  });
  it('una respuesta de la cuenta anterior no vuelve a mostrar sus movimientos', async () => {
    http.expectOne('/api/categorias').flush(categories); const old = http.expectOne(r => r.url === '/api/movimientos');
    TestBed.inject(AuthService).cerrarSesion(); await harness.fixture.whenStable();
    expect(old.cancelled).toBe(true); expect(harness.routeNativeElement?.textContent).not.toContain('Ingreso histórico');
  });
});
