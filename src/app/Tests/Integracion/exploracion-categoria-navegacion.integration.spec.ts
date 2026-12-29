import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { ChartConfiguration } from 'chart.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { PeriodoService } from '../../Services/periodo.service';

const chart = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('chart.js/auto', () => ({ default: class {
  constructor(canvas: HTMLCanvasElement, config: unknown) { chart.create(canvas, config); }
  destroy() {}
} }));

describe('HU-14: selección real de segmento, leyenda y tabla y errores de navegación', () => {
  let fixture: ComponentFixture<TotalesCategorias>; let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>; let period: PeriodoService;
  const ids = ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222'];
  beforeEach(async () => {
    chart.create.mockClear();
    await TestBed.configureTestingModule({ imports: [TotalesCategorias], providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([]), PeriodoService] }).compileComponents();
    http = TestBed.inject(HttpTestingController); navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    login(); period = TestBed.inject(PeriodoService); period.establecer({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-03' });
    fixture = TestBed.createComponent(TotalesCategorias); fixture.detectChanges(); flush(); await settled();
  });
  afterEach(() => { fixture.destroy(); http.verify(); vi.restoreAllMocks(); });
  function login(id = 'a') {
    TestBed.inject(AuthService).iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  function flush() {
    const req = http.expectOne(r => r.url === '/api/informes/categorias');
    req.flush(JSON.stringify({ fechaDesde: req.request.params.get('fechaDesde'), fechaHasta: req.request.params.get('fechaHasta'), type: Number(req.request.params.get('type')), totalArs: 100,
      categorias: ids.map((id, index) => ({ categoryId: id, categoryName: 'Nombre duplicado', isArchived: index === 1, totalArs: index ? 20 : 80, porcentaje: index ? 20 : 80 })) }));
  }
  async function settled() { fixture.detectChanges(); await fixture.whenStable(); await vi.dynamicImportSettled(); fixture.detectChanges(); }
  function config() { return chart.create.mock.calls.at(-1)![1] as ChartConfiguration<'pie', number[], string>; }
  function select(origin: string, cfg = config()) {
    if (origin === 'tabla') (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.enlace-categoria')[1].click();
    else if (origin === 'segmento') (cfg.options!.onClick as unknown as (...args: unknown[]) => void)({}, [{ index: 1 }], {});
    else (cfg.options!.plugins!.legend!.onClick as unknown as (...args: unknown[]) => void)({}, { index: 1 }, {});
  }
  it.each(['tabla', 'segmento', 'leyenda'])('%s abre la categoría archivada por ID con fechas/tipo y primera página', async origin => {
    select(origin); await settled();
    expect(navigate).toHaveBeenCalledOnce(); expect(navigate).toHaveBeenCalledWith(['/movimientos'], { queryParams: { fechaDesde: '2000-01-01', fechaHasta: '2000-01-03', type: 2, categoryId: ids[1], pagina: 1, tamanioPagina: 20 } });
    const label = (fixture.nativeElement as HTMLElement).querySelectorAll('.enlace-categoria')[1].getAttribute('aria-label'); expect(label).toContain('archivada');
  });
  it.each([false, true])('navegación cancelada/rechazada muestra error sanitizado (rechazo: %s)', async reject => {
    if (reject) navigate.mockRejectedValueOnce(new Error('detalle privado de navegación')); else navigate.mockResolvedValueOnce(false);
    select('tabla'); await settled(); const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('No se pudo abrir los movimientos de la categoría'); expect(text).not.toContain('detalle privado');
    select('tabla'); await settled(); expect(navigate).toHaveBeenCalledTimes(2); expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('No se pudo abrir');
  });
  it.each(['período', 'sesión', 'tipo'])('callback de un informe anterior no navega después de cambiar %s', async change => {
    const old = config();
    if (change === 'período') period.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-03' });
    else if (change === 'sesión') login('b');
    else { const select = (fixture.nativeElement as HTMLElement).querySelector('select')!; select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); }
    await settled(); select('segmento', old); expect(navigate).not.toHaveBeenCalled(); flush(); await settled();
    select('leyenda'); await settled(); expect(navigate).toHaveBeenCalledOnce();
    if (change === 'período') expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { fechaDesde: '2000-02-01' } });
    if (change === 'tipo') expect(navigate.mock.calls[0][1]).toMatchObject({ queryParams: { type: 1 } });
  });
  it('un rechazo tardío no muestra error sobre un período nuevo', async () => {
    let complete!: (value: boolean) => void; navigate.mockReturnValueOnce(new Promise<boolean>(resolve => complete = resolve)); select('tabla');
    period.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-02-03' }); await settled(); flush(); await settled();
    complete(false); await settled(); expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('No se pudo abrir');
  });
});
