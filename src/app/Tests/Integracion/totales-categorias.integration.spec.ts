import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ChartConfiguration } from 'chart.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { CategoriasService } from '../../Services/categorias.service';
import { MovimientosService } from '../../Services/movimientos.service';
import { PeriodoService } from '../../Services/periodo.service';

// Configuración y componentes reales; solo se sustituye el dibujo en canvas.
const drawing = vi.hoisted(() => ({ create: vi.fn(), destroy: vi.fn(), fail: false }));
vi.mock('chart.js/auto', () => ({ default: class {
  constructor(canvas: HTMLCanvasElement, config: unknown) {
    drawing.create(canvas, config); if (drawing.fail) throw new Error('Canvas no disponible');
  }
  destroy() { drawing.destroy(); }
} }));
const path = '/api/informes/categorias';
function reportBody(req: TestRequest, empty = false, large = false) {
  return `{"fechaDesde":"${req.request.params.get('fechaDesde')}","fechaHasta":"${req.request.params.get('fechaHasta')}","type":${req.request.params.get('type')},"totalArs":${empty ? '0' : large ? '19999999999999999.98' : '100'},"categorias":${empty ? '[]' : large ? '[{"categoryId":"a","categoryName":"Histórica","isArchived":true,"totalArs":19999999999999999.98,"porcentaje":100}]' : '[{"categoryId":"a","categoryName":"Histórica","isArchived":true,"totalArs":80,"porcentaje":80},{"categoryId":"b","categoryName":"Otros","isArchived":false,"totalArs":20,"porcentaje":20}]'}}`;
}

describe('HU-13: gráfico circular y tabla con servicios y sesión reales', () => {
  let fixture: ComponentFixture<TotalesCategorias> | undefined;
  let http: HttpTestingController; let auth: AuthService; let period: PeriodoService;
  const initial = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-03' };
  beforeEach(async () => {
    fixture = undefined; drawing.create.mockClear(); drawing.destroy.mockClear(); drawing.fail = false;
    await TestBed.configureTestingModule({ imports: [TotalesCategorias], providers: [
      provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes), PeriodoService,
    ] }).compileComponents();
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService); period = TestBed.inject(PeriodoService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true); login();
  });
  afterEach(() => { fixture?.destroy(); http.verify(); vi.restoreAllMocks(); });
  function login(id = 'a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  function mount(hasPeriod = true) {
    if (hasPeriod) period.establecer(initial); fixture = TestBed.createComponent(TotalesCategorias); fixture.detectChanges();
  }
  function root(): HTMLElement { return fixture!.nativeElement; }
  function request() { return http.expectOne(r => r.url === path); }
  function response(req: TestRequest, empty = false, large = false) { req.flush(reportBody(req, empty, large)); }
  async function settled() { fixture!.detectChanges(); await fixture!.whenStable(); await vi.dynamicImportSettled(); fixture!.detectChanges(); await fixture!.whenStable(); }
  async function select(value: string) {
    const el = root().querySelector<HTMLSelectElement>('#tipo-informe-categorias')!; el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); await settled();
  }
  function retry() { Array.from(root().querySelectorAll('button')).find(button => button.textContent!.trim() === 'Reintentar')!.click(); fixture!.detectChanges(); }
  function write(method: string) {
    const api = TestBed.inject(MovimientosService);
    const body = { type: 2 as const, categoryId: 'a', importeOriginal: '10', moneda: 1 as const, fecha: '2000-01-01', descripcion: '' };
    if (method === 'POST') api.crear(body).subscribe({ error: () => undefined }); else if (method === 'PUT') api.actualizar('m1', body).subscribe({ error: () => undefined }); else api.eliminar('m1').subscribe({ error: () => undefined });
    return http.expectOne(method === 'POST' ? '/api/movimientos' : '/api/movimientos/m1');
  }
  it('sin período no consulta ni inventa proporciones', async () => {
    mount(false); await settled(); http.expectNone(r => r.url === path); expect(root().textContent).toContain('Seleccioná un período válido'); expect(drawing.create).not.toHaveBeenCalled();
  });
  it('sin sesión no consulta aunque haya período', async () => {
    auth.cerrarSesion(); mount(); await settled(); http.expectNone(r => r.url === path); expect(drawing.create).not.toHaveBeenCalled();
  });
  it('inicia con egresos, muestra carga accesible y envía fechas/tipo/JWT', async () => {
    mount(); const req = request(); expect(req.request.params.get('type')).toBe('2'); expect(req.request.params.get('fechaDesde')).toBe(initial.fechaDesde);
    expect(req.request.params.get('fechaHasta')).toBe(initial.fechaHasta); expect(req.request.headers.get('Authorization')).toBe('Bearer token-a');
    expect(root().querySelector<HTMLSelectElement>('select')!.value).toBe('2'); expect(root().querySelector('section')!.getAttribute('aria-busy')).toBe('true');
    expect(root().textContent).toContain('Cargando informe'); expect(root().querySelector('canvas')).toBeNull(); response(req); await settled();
  });
  it('gráfico y tabla usan nombres, importes y porcentajes de la misma respuesta con archivadas visibles', async () => {
    mount(); response(request()); await settled(); expect(drawing.create).toHaveBeenCalledOnce();
    const config = drawing.create.mock.calls[0][1] as ChartConfiguration<'pie', number[], string>;
    expect(config.type).toBe('pie'); expect(config.data.labels).toEqual(['Histórica', 'Otros']); expect(config.data.datasets[0].data).toEqual([80, 20]);
    const rows = root().querySelectorAll('tbody tr'); expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Histórica'); expect(rows[0].textContent).toContain('Archivada'); expect(rows[0].textContent).toContain('ARS 80,00'); expect(rows[0].textContent).toContain('80,00%');
    expect(rows[1].textContent).toContain('ARS 20,00'); expect(root().querySelector('.total')!.textContent).toContain('ARS 100,00');
    expect(root().textContent).toContain('01/01/2000'); expect(root().textContent).toContain('03/01/2000'); expect(root().querySelector('canvas')!.getAttribute('role')).toBe('img');
    expect(root().querySelector('caption')!.textContent).toContain('Egresos por categoría');
  });
  it('tabla y total conservan centavos grandes aunque las coordenadas usen Number', async () => {
    mount(); response(request(), false, true); await settled();
    expect(root().querySelector('.total')!.textContent).toContain('19.999.999.999.999.999,98'); expect(root().querySelector('tbody')!.textContent).toContain('19.999.999.999.999.999,98'); expect(root().querySelector('tbody')!.textContent).toContain('100,00%');
  });
  it('alternar a ingresos cancela la respuesta anterior y actualiza tabla/gráfico', async () => {
    mount(); const old = request(); await select('1'); expect(old.cancelled).toBe(true);
    const current = request(); expect(current.request.params.get('type')).toBe('1'); response(current); await settled();
    expect(root().querySelector('caption')!.textContent).toContain('Ingresos por categoría'); expect(root().querySelector('.total')!.textContent).toContain('Total de Ingresos');
    await select('2'); expect(root().querySelector('table')).toBeNull(); expect(drawing.destroy).toHaveBeenCalledOnce(); response(request()); await settled(); expect(drawing.create).toHaveBeenCalledTimes(2);
  });
  it.each(['1', '2'])('tipo %s sin datos informa vacío sin canvas ni tabla ficticios', async type => {
    mount(); if (type === '1') { request(); await select('1'); }
    response(request(), true); await settled();
    expect(root().textContent).toContain(type === '1' ? 'No hay Ingresos para representar' : 'No hay Egresos para representar');
    expect(root().querySelector('canvas')).toBeNull(); expect(root().querySelector('table')).toBeNull(); expect(drawing.create).not.toHaveBeenCalled(); expect(root().querySelector('.total')!.textContent).toContain('ARS 0,00');
  });
  it('un total cero no dibuja proporciones aunque la respuesta contenga una fila en cero', async () => {
    mount(); const req = request(); const body = JSON.parse(reportBody(req)); body.totalArs = 0; body.categorias = [{ categoryId: 'a', categoryName: 'Cero', isArchived: false, totalArs: 0, porcentaje: 0 }];
    req.flush(JSON.stringify(body)); await settled(); expect(root().querySelector('canvas')).toBeNull(); expect(drawing.create).not.toHaveBeenCalled();
  });
  it('período/tipo idénticos y perfil con mismo token no duplican consultas', async () => {
    mount(); response(request()); await settled(); period.establecer({ ...initial }); await select('2');
    auth.obtenerPerfil().subscribe(); http.expectOne('/api/auth/me').flush({ id: 'a', email: 'nuevo@example.com' }); await settled();
    http.expectNone(r => r.url === path); expect(drawing.create).toHaveBeenCalledOnce();
  });
  it('cambiar período destruye gráfico y limpiar período cancela la nueva solicitud', async () => {
    mount(); response(request()); await settled(); period.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-03' }); await settled();
    expect(drawing.destroy).toHaveBeenCalledOnce(); const pending = request(); expect(pending.request.params.get('fechaDesde')).toBe('2000-02-01'); period.limpiar(); await settled();
    expect(pending.cancelled).toBe(true); expect(root().querySelector('table')).toBeNull();
  });
  it.each([400, 500, 0])('error %s descarta datos anteriores y permite reintentar período/tipo vigentes', async status => {
    mount(); response(request()); await settled(); await select('1'); const req = request();
    if (status === 0) req.error(new ProgressEvent('error')); else req.flush('{"detail":"información privada"}', { status, statusText: 'Error' }); await settled();
    expect(root().querySelector('[role="alert"]')).not.toBeNull(); expect(root().querySelector('table')).toBeNull(); expect(root().querySelector('canvas')).toBeNull(); expect(root().textContent).not.toContain('información privada'); expect(root().textContent).not.toContain('No hay Ingresos');
    retry(); const next = request(); expect(next.request.params.get('type')).toBe('1'); expect(next.request.params.get('fechaDesde')).toBe(initial.fechaDesde); response(next); await settled();
  });
  it.each(['POST', 'PUT', 'DELETE'])('confirmar %s recarga el informe y reemplaza Chart', async method => {
    mount(); response(request()); await settled(); const req = write(method); await settled(); http.expectNone(r => r.url === path);
    if (method === 'DELETE') req.flush(null); else req.flush('{"id":"m1"}'); await settled(); response(request()); await settled();
    expect(drawing.create).toHaveBeenCalledTimes(2); expect(drawing.destroy).toHaveBeenCalledOnce();
  });
  it.each(['renombrar', 'archivar'])('confirmar %s categoría actualiza nombre/estado manteniendo importes', async operation => {
    mount(); response(request()); await settled(); const api = TestBed.inject(CategoriasService);
    if (operation === 'renombrar') { api.renombrar('a', { name: 'Nuevo nombre' }).subscribe(); http.expectOne('/api/categorias/a').flush({ id: 'a', name: 'Nuevo nombre', type: 2, isArchived: true }); }
    else { api.archivar('a').subscribe(); http.expectOne('/api/categorias/a/archivar').flush(null); }
    await settled(); const req = request(); const body = JSON.parse(reportBody(req)); body.categorias[0].categoryName = 'Nuevo nombre'; req.flush(JSON.stringify(body)); await settled();
    expect(root().querySelector('tbody')!.textContent).toContain('Nuevo nombre'); expect(root().querySelector('tbody')!.textContent).toContain('Archivada'); expect(root().querySelector('.total')!.textContent).toContain('ARS 100,00');
    const config = drawing.create.mock.calls[1][1] as ChartConfiguration<'pie', number[], string>; expect(config.data.labels![0]).toBe('Nuevo nombre');
  });
  it('una escritura fallida conserva el informe sin recargar', async () => {
    mount(); response(request()); await settled(); write('PUT').flush('{}', { status: 500, statusText: 'Error' }); await settled();
    http.expectNone(r => r.url === path); expect(drawing.create).toHaveBeenCalledOnce(); expect(drawing.destroy).not.toHaveBeenCalled();
  });
  it('cambio de cuenta cancela lo pendiente y solicita informe con JWT nuevo', async () => {
    mount(); const old = request(); login('b'); await settled(); expect(old.cancelled).toBe(true); const current = request();
    expect(current.request.headers.get('Authorization')).toBe('Bearer token-b'); response(current, true); await settled();
  });
  it('cerrar sesión destruye gráfico y elimina datos privados', async () => {
    mount(); response(request()); await settled(); auth.cerrarSesion(); await settled(); expect(root().querySelector('canvas')).toBeNull(); expect(root().querySelector('table')).toBeNull(); expect(drawing.destroy).toHaveBeenCalledOnce(); http.expectNone(r => r.url === path);
  });
  it('un 401 cierra sesión sin simular informe vacío', async () => {
    mount(); request().flush('{}', { status: 401, statusText: 'Unauthorized' }); await settled(); expect(auth.usuario()).toBeNull(); expect(root().querySelector('canvas')).toBeNull(); expect(root().textContent).not.toContain('No hay Egresos');
  });
  it('fallo de canvas mantiene tabla exacta y ofrece reintento', async () => {
    drawing.fail = true; mount(); response(request()); await settled(); expect(root().textContent).toContain('No se pudo mostrar el gráfico'); expect(root().querySelectorAll('tbody tr')).toHaveLength(2);
    drawing.fail = false; retry(); response(request()); await settled(); expect(root().querySelector('[role="alert"]')).toBeNull(); expect(drawing.create).toHaveBeenCalledTimes(2);
  });
  it('destruir el componente cancela la consulta pendiente', () => {
    mount(); const pending = request(); fixture!.destroy(); fixture = undefined; expect(pending.cancelled).toBe(true);
  });
  it('destruir el componente libera el Chart creado', async () => {
    mount(); response(request()); await settled(); fixture!.destroy(); fixture = undefined; expect(drawing.destroy).toHaveBeenCalledOnce();
  });
});

describe('HU-13: informe en panel completo con selector compartido', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController;
  const url = '/panel?fechaDesde=2000-01-01&fechaHasta=2000-01-03';
  beforeEach(async () => {
    drawing.create.mockClear(); drawing.destroy.mockClear(); drawing.fail = false;
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] });
    http = TestBed.inject(HttpTestingController); TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
    harness = await RouterTestingHarness.create(); await harness.navigateByUrl(url);
    http.expectOne('/api/auth/me').flush({ id: 'a', email: 'a@example.com' }); http.expectOne('/api/capital').flush('{"capitalTotalArs":110}');
    fillSummary(req('/api/resumen')); fillEvolution(req('/api/evolucion')); const initial = req(path); initial.flush(reportBody(initial)); await render();
  });
  afterEach(() => { harness.fixture.destroy(); http.verify(); });
  function req(url: string) { return http.expectOne(r => r.url === url); }
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function fillSummary(request: TestRequest) { request.flush(JSON.stringify({ fechaDesde: request.request.params.get('fechaDesde'), fechaHasta: request.request.params.get('fechaHasta'), ingresosArs: 210, egresosArs: 100, resultadoArs: 110, totalMovimientos: 4 })); }
  function fillEvolution(request: TestRequest) { request.flush(JSON.stringify({ fechaDesde: request.request.params.get('fechaDesde'), fechaHasta: request.request.params.get('fechaHasta'), puntos: [{ fecha: request.request.params.get('fechaDesde'), ingresosArs: 210, egresosArs: 100 }], totalMovimientos: 4 })); }
  async function render() { harness.detectChanges(); await harness.fixture.whenStable(); await vi.dynamicImportSettled(); harness.detectChanges(); }
  it('cambiar tipo actualiza solo informe sin consultar resumen/evolución/capital', async () => {
    const select = root().querySelector<HTMLSelectElement>('#tipo-informe-categorias')!; select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); await render();
    const report = req(path); expect(report.request.params.get('type')).toBe('1'); report.flush(reportBody(report)); await render();
    http.expectNone(r => ['/api/resumen', '/api/evolucion', '/api/capital'].includes(r.url)); expect(root().querySelector('.importe')!.textContent).toBe('ARS 110,00');
    expect(root().querySelector('.informe-categorias caption')!.textContent).toContain('Ingresos');
  });
  it('el selector de período actualiza informe, resumen y evolución con las mismas fechas sin cambiar capital', async () => {
    for (const [id, value] of [['desde', '2000-02-01'], ['hasta', '2000-02-03']]) {
      const input = root().querySelector<HTMLInputElement>(`#resumen-${id}`)!; input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    root().querySelector('.resumen form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await harness.fixture.whenStable(); harness.detectChanges();
    const summary = req('/api/resumen'); const evolution = req('/api/evolucion'); const report = req(path);
    expect(report.request.params.get('fechaDesde')).toBe('2000-02-01'); expect(report.request.params.get('fechaDesde')).toBe(summary.request.params.get('fechaDesde'));
    expect(report.request.params.get('fechaHasta')).toBe(evolution.request.params.get('fechaHasta')); expect(report.request.params.get('type')).toBe('2');
    fillSummary(summary); fillEvolution(evolution); report.flush(reportBody(report)); await render(); http.expectNone('/api/capital');
    expect(root().querySelector('.informe-categorias')!.textContent).toContain('01/02/2000'); expect(root().querySelector('.importe')!.textContent).toBe('ARS 110,00');
  });
  it('editar un movimiento recarga informe, resumen, evolución y capital', async () => {
    const previousCanvas = root().querySelector('.informe-categorias canvas');
    expect(previousCanvas).not.toBeNull();
    TestBed.inject(MovimientosService).actualizar('m1', { type: 2, categoryId: 'a', importeOriginal: '10', moneda: 1, fecha: '2000-01-01', descripcion: '' }).subscribe();
    http.expectOne('/api/movimientos/m1').flush('{"id":"m1"}'); harness.detectChanges();
    fillSummary(req('/api/resumen')); fillEvolution(req('/api/evolucion')); req('/api/capital').flush('{"capitalTotalArs":110}'); const report = req(path);
    expect(report.request.params.get('fechaDesde')).toBe('2000-01-01');
    const updated = JSON.parse(reportBody(report));
    updated.categorias[0].totalArs = 60; updated.categorias[0].porcentaje = 60;
    updated.categorias[1].totalArs = 40; updated.categorias[1].porcentaje = 40;
    report.flush(JSON.stringify(updated)); await render();
    // El panel comprueba la actualización visible. Las llamadas al constructor y
    // destroy de Chart se verifican en los casos del componente de esta suite.
    const currentCanvas = root().querySelector('.informe-categorias canvas');
    expect(currentCanvas).not.toBeNull(); expect(currentCanvas).not.toBe(previousCanvas);
    expect(previousCanvas!.isConnected).toBe(false);
    const rows = root().querySelectorAll('.informe-categorias tbody tr');
    expect(rows[0].textContent).toContain('ARS 60,00'); expect(rows[0].textContent).toContain('60,00%');
    expect(rows[1].textContent).toContain('ARS 40,00'); expect(rows[1].textContent).toContain('40,00%');
  });
});
