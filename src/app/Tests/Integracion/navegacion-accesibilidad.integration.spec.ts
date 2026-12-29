import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EvolucionPeriodo } from '../../Componentes/evolucion-periodo/evolucion-periodo';
import { TotalesCategorias } from '../../Componentes/totales-categorias/totales-categorias';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { Panel } from '../../Paginas/panel/panel';
import { AuthService } from '../../Services/auth.service';

// Los gráficos no participan de estos recorridos; se conservan las páginas,
// enlaces, guards, formularios y servicios reales con transporte HTTP controlado.
@Component({ selector: 'app-evolucion-periodo', standalone: true, template: '' })
class EvolucionPeriodoStub {}

@Component({ selector: 'app-totales-categorias', standalone: true, template: '' })
class TotalesCategoriasStub {}

describe('HU-05 y HU-17: filtros entre páginas y acción de eliminación accesible', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let dialogDescriptor: PropertyDescriptor | undefined;
  const categories = [
    { id: '11111111-1111-1111-1111-111111111111', name: 'Sueldo histórico', type: 1, isArchived: true },
    { id: '22222222-2222-2222-2222-222222222222', name: 'Alimentación', type: 2, isArchived: false },
  ];

  beforeEach(async () => {
    dialogDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    // jsdom no ofrece el diálogo modal nativo; no se simula el botón de apertura.
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: function (this: HTMLDialogElement) { this.setAttribute('open', ''); },
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter(routes),
      ],
    }).overrideComponent(Panel, {
      remove: { imports: [EvolucionPeriodo, TotalesCategorias] },
      add: { imports: [EvolucionPeriodoStub, TotalesCategoriasStub] },
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).iniciarSesion({ email: 'revision@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({
      accessToken: 'token-revision',
      expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(),
      user: { id: 'revision', email: 'revision@example.com' },
    });
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    harness.fixture.destroy();
    if (dialogDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', dialogDescriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    http.verify();
  });

  function root(): HTMLElement { return harness.routeNativeElement!; }

  async function follow(path: string): Promise<void> {
    const link = Array.from(root().querySelectorAll<HTMLAnchorElement>('a[href]'))
      .find(item => item.getAttribute('href')!.split('?')[0] === path);
    expect(link).toBeDefined();
    link!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function respondPanel(): void {
    http.expectOne('/api/auth/me').flush({ id: 'revision', email: 'revision@example.com' });
    http.expectOne('/api/capital').flush('{"capitalTotalArs":3100}');
    harness.detectChanges();
    const summary = http.expectOne(request => request.url === '/api/resumen');
    summary.flush(JSON.stringify({
      fechaDesde: summary.request.params.get('fechaDesde'),
      fechaHasta: summary.request.params.get('fechaHasta'),
      ingresosArs: 3100, egresosArs: 0, resultadoArs: 3100, totalMovimientos: 31,
    }));
    harness.detectChanges();
  }

  function respondList(type: 1 | 2, pagina = 2): void {
    const category = categories[type - 1];
    http.expectOne('/api/categorias').flush(categories);
    const request = http.expectOne(item => item.url === '/api/movimientos');
    expect(Object.fromEntries(request.request.params.keys().map(key => [key, request.request.params.get(key)])))
      .toEqual({
        fechaDesde: '2000-01-01', fechaHasta: '2000-01-31', type: String(type),
        categoryId: category.id, pagina: String(pagina), tamanioPagina: '15',
      });
    request.flush(JSON.stringify({
      registros: Array.from({ length: 15 }, (_, index) => ({
        id: `movimiento-${index}`, type, categoryId: category.id, categoryName: category.name,
        fecha: '2000-01-15', descripcion: 'Movimiento de prueba', importeOriginal: 100,
        moneda: 1, importeArs: 100, cotizacionAplicada: null,
        fechaActualizacionFuenteUtc: null, convertidoEnUtc: null,
        createdAtUtc: '2000-01-15T12:00:00Z', updatedAtUtc: '2000-01-15T12:00:00Z',
      })),
      pagina, tamanioPagina: 15, totalRegistros: 31, totalPaginas: 3, totalArs: 3100,
      ingresosArs: type === 1 ? 3100 : 0, egresosArs: type === 2 ? 3100 : 0,
      resultadoArs: type === 1 ? 3100 : -3100,
    }));
    harness.detectChanges();
  }

  function listUrl(type: 1 | 2): string {
    return `/movimientos?fechaDesde=2000-01-01&fechaHasta=2000-01-31&type=${type}&categoryId=${categories[type - 1].id}&pagina=2&tamanioPagina=15`;
  }

  it.each([1, 2] as const)('conserva período, tipo %s, categoría, página y tamaño al pasar por Categorías', async type => {
    await harness.navigateByUrl(listUrl(type));
    respondList(type);
    const router = TestBed.inject(Router);
    const previous = router.parseUrl(router.url).queryParams;

    await follow('/panel');
    respondPanel();
    expect(router.parseUrl(router.url).queryParams).toEqual(previous);

    await follow('/categorias');
    http.expectOne('/api/categorias').flush(categories);
    harness.detectChanges();
    expect(router.parseUrl(router.url).queryParams).toEqual(previous);

    await follow('/panel');
    respondPanel();
    expect(router.parseUrl(router.url).queryParams).toEqual(previous);

    await follow('/movimientos');
    respondList(type);
    expect(router.parseUrl(router.url).queryParams).toEqual(previous);
    expect(root().querySelector<HTMLInputElement>('#fechaDesde')!.value).toBe('2000-01-01');
    expect(root().querySelector<HTMLInputElement>('#fechaHasta')!.value).toBe('2000-01-31');
    expect(root().querySelector<HTMLSelectElement>('#categoria')!.value).toBe(categories[type - 1].id);
    expect(root().querySelector<HTMLSelectElement>('#tipo')!.selectedOptions[0].textContent)
      .toContain(type === 1 ? 'Ingreso' : 'Egreso');
    expect(root().querySelector<HTMLSelectElement>('#tamanioPagina')!.selectedOptions[0].textContent!.trim()).toBe('15');
    expect(root().textContent).toContain('Página 2 de 3');
  });

  it('Eliminar es un botón nativo enfocable que abre confirmación y permite cancelar sin borrar', async () => {
    await harness.navigateByUrl(listUrl(2));
    respondList(2);
    const action = root().querySelector<HTMLButtonElement>('.botonEliminar')!;
    expect(action.tagName).toBe('BUTTON');
    expect(action.type).toBe('button');
    expect(action.disabled).toBe(false);
    expect(action.getAttribute('aria-label')).toContain('Eliminar egreso');
    action.focus();
    expect(document.activeElement).toBe(action);

    action.click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(root().querySelector('dialog[open]')).not.toBeNull();
    http.expectNone(request => request.method === 'DELETE');

    root().querySelector<HTMLButtonElement>('dialog button[autofocus]')!.click();
    harness.detectChanges();
    expect(root().querySelector('dialog')).toBeNull();
    expect(root().querySelectorAll('tbody tr')).toHaveLength(15);
    http.expectNone(request => request.method === 'DELETE');
  });
});
