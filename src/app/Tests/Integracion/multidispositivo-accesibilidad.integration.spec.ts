import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';

describe('HU-17: etiquetas, estados, formularios y acciones accesibles con router real', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController; let dialogDescriptor: PropertyDescriptor | undefined;
  const category = '11111111-1111-1111-1111-111111111111';
  const categories = [{ id: category, name: 'Ingreso histórico', type: 1, isArchived: false }];
  const row = { id: 'm1', type: 1, categoryId: category, categoryName: 'Ingreso histórico', fecha: '2024-02-29', descripcion: 'Descripción extensa de prueba', importeOriginal: 100, moneda: 1, importeArs: 100,
    cotizacionAplicada: null, fechaActualizacionFuenteUtc: null, convertidoEnUtc: null, createdAtUtc: '2024-02-29T12:00:00Z', updatedAtUtc: '2024-02-29T12:00:00Z' };
  beforeEach(async () => {
    dialogDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] });
    http = TestBed.inject(HttpTestingController); harness = await RouterTestingHarness.create();
  });
  afterEach(() => {
    try {
      harness?.fixture.destroy(); http?.verify();
    } finally {
      if (dialogDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', dialogDescriptor); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
      TestBed.resetTestingModule();
    }
  });
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function login() {
    TestBed.inject(AuthService).iniciarSesion({ email: 'a@example.com', password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token-a', expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id: 'a', email: 'a@example.com' } });
  }
  async function open(path: string) {
    if (!['/registro', '/iniciar-sesion'].includes(path)) login();
    await harness.navigateByUrl(path);
    if (['/categorias', '/movimientos/nuevo', '/movimientos'].includes(path)) http.expectOne('/api/categorias').flush(categories);
    if (path === '/movimientos') http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page()));
    harness.detectChanges();
  }
  function page(number = 1, empty = false) { return { registros: empty ? [] : [row], pagina: number, tamanioPagina: 1, totalRegistros: empty ? 0 : 3, totalPaginas: empty ? 0 : 3, totalArs: empty ? 0 : 600, ingresosArs: empty ? 0 : 600, egresosArs: 0, resultadoArs: empty ? 0 : 600 }; }
  function labelsAndDescriptions() {
    const controls = Array.from(root().querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea'));
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(control.id).not.toBe(''); const label = root().querySelector<HTMLLabelElement>(`label[for="${control.id}"]`);
      expect(label, `Etiqueta de ${control.id}`).not.toBeNull(); expect(label!.textContent!.trim().length).toBeGreaterThan(0);
      for (const id of (control.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)) expect(root().querySelector(`#${id}`), `Descripción de ${control.id}: ${id}`).not.toBeNull();
    }
  }
  it.each(['/registro', '/iniciar-sesion', '/movimientos/nuevo', '/categorias', '/balance', '/movimientos'])('%s tiene título en español, controles etiquetados y descripciones resolubles', async path => {
    await open(path); expect(root().querySelector('h1')!.textContent!.trim().length).toBeGreaterThan(0); labelsAndDescriptions();
    const first = root().querySelector<HTMLInputElement>('input')!; first.focus(); expect(document.activeElement).toBe(first);
  });
  it.each(['/registro', '/iniciar-sesion', '/balance'])('validación de %s asocia mensajes y aria-invalid a los controles', async path => {
    await open(path); root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); harness.detectChanges(); labelsAndDescriptions();
    expect(root().querySelectorAll('[aria-invalid="true"]').length).toBeGreaterThan(0); http.expectNone(r => r.method === 'POST');
  });
  it('acceso usa envío nativo del formulario, anuncia carga y error sin exponer el cuerpo privado', async () => {
    await open('/iniciar-sesion');
    for (const [id, value] of [['email', 'a@example.com'], ['password', 'Clave1!']]) {
      const input = root().querySelector<HTMLInputElement>(`#${id}`)!; input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    harness.detectChanges(); const form = root().querySelector<HTMLFormElement>('form')!; const button = root().querySelector<HTMLButtonElement>('button[type=submit]')!;
    button.focus(); expect(document.activeElement).toBe(button); form.requestSubmit(button); harness.detectChanges();
    expect(form.getAttribute('aria-busy')).toBe('true'); expect(button.disabled).toBe(true);
    http.expectOne('/api/auth/login').flush({ detail: 'cuenta privada' }, { status: 401, statusText: 'Unauthorized' }); harness.detectChanges();
    expect(root().querySelector('[role="alert"]')).not.toBeNull(); expect(root().textContent).not.toContain('cuenta privada'); expect(button.disabled).toBe(false);
  });
  it('listado anuncia carga, error y vacío; el reintento es un botón enfocable', async () => {
    login(); await harness.navigateByUrl('/movimientos'); http.expectOne('/api/categorias').flush(categories); harness.detectChanges();
    expect(root().querySelector('[aria-label="Resultados"]')!.getAttribute('aria-busy')).toBe('true'); expect(root().querySelector('[aria-label="Resultados"] [role="status"]')!.textContent).toContain('Cargando movimientos');
    http.expectOne(r => r.url === '/api/movimientos').flush('{}', { status: 500, statusText: 'Error' }); harness.detectChanges();
    const alert = root().querySelector('[role="alert"]')!; expect(alert).not.toBeNull(); const retry = Array.from(alert.querySelectorAll('button')).find(button => button.textContent!.trim() === 'Reintentar')!;
    retry.focus(); expect(document.activeElement).toBe(retry); retry.click(); harness.detectChanges();
    http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page(1, true))); harness.detectChanges();
    expect(root().textContent).toContain('No hay movimientos que coincidan'); expect(root().querySelector('[aria-label="Resultados"]')!.getAttribute('aria-busy')).toBe('false');
  });
  it('tabla desplazable tiene región enfocable, caption/cabeceras y paginación anunciada sin perder totales', async () => {
    login(); await harness.navigateByUrl('/movimientos?tamanioPagina=1'); http.expectOne('/api/categorias').flush(categories); http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify(page())); harness.detectChanges();
    const region = root().querySelector<HTMLElement>('.tabla-scroll')!; expect(region.getAttribute('role')).toBe('region'); expect(region.tabIndex).toBe(0); region.focus(); expect(document.activeElement).toBe(region);
    expect(getComputedStyle(region).overflowX).toBe('auto'); expect(region.getAttribute('aria-label')).toContain('Tabla'); expect(region.querySelector('caption')!.textContent!.trim().length).toBeGreaterThan(0); expect(region.querySelectorAll('th[scope="col"]').length).toBeGreaterThan(0);
    expect(region.textContent).toContain('29/02/2024');
    const next = Array.from(root().querySelectorAll('button')).find(button => button.textContent!.trim() === 'Siguiente')!; next.focus(); expect(document.activeElement).toBe(next); next.click(); await harness.fixture.whenStable();
    const req = http.expectOne(r => r.url === '/api/movimientos'); expect(req.request.params.get('pagina')).toBe('2'); expect(req.request.params.get('tamanioPagina')).toBe('1'); req.flush(JSON.stringify(page(2))); harness.detectChanges();
    expect(root().querySelector('.paginacion [aria-live="polite"]')!.textContent).toContain('Página 2 de 3'); expect(root().querySelector('.totales')!.textContent).toContain('600,00'); expect(root().querySelectorAll('tbody tr')).toHaveLength(1);
  });
  it('cambios de filtros deshabilitan Eliminar para no actuar sobre resultados anteriores', async () => {
    await open('/movimientos'); const input = root().querySelector<HTMLInputElement>('#fechaHasta')!; input.value = '2024-02-29'; input.dispatchEvent(new Event('input', { bubbles: true })); harness.detectChanges();
    const action = root().querySelector<HTMLButtonElement>('.botonEliminar')!; expect(action.tagName).toBe('BUTTON'); expect(action.disabled).toBe(true); action.click(); harness.detectChanges(); expect(root().querySelector('dialog')).toBeNull(); http.expectNone(r => r.method === 'DELETE');
  });
  it('confirmación tiene nombre/descripción accesibles y cancel de Escape cierra sin borrar', async () => {
    await open('/movimientos'); root().querySelector<HTMLButtonElement>('.botonEliminar')!.click(); harness.detectChanges(); await harness.fixture.whenStable();
    const dialog = root().querySelector<HTMLDialogElement>('dialog')!;
    for (const attribute of ['aria-labelledby', 'aria-describedby']) expect(root().querySelector(`#${dialog.getAttribute(attribute)}`)).not.toBeNull();
    expect(dialog.textContent).toContain('Eliminar movimiento'); const cancel = new Event('cancel', { cancelable: true }); dialog.dispatchEvent(cancel); harness.detectChanges();
    expect(cancel.defaultPrevented).toBe(true); expect(root().querySelector('dialog')).toBeNull(); expect(root().querySelectorAll('tbody tr')).toHaveLength(1); http.expectNone(r => r.method === 'DELETE');
  });
  it('eliminación pendiente bloquea confirmaciones duplicadas y su error conserva datos accesibles', async () => {
    await open('/movimientos'); root().querySelector<HTMLButtonElement>('.botonEliminar')!.click(); harness.detectChanges(); await harness.fixture.whenStable();
    const confirm = root().querySelector<HTMLButtonElement>('dialog .peligro')!; confirm.click(); harness.detectChanges(); const req = http.expectOne('/api/movimientos/m1');
    expect(confirm.disabled).toBe(true); expect(root().querySelector('dialog')!.getAttribute('aria-busy')).toBe('true'); expect(root().querySelector<HTMLButtonElement>('.botonEliminar')!.disabled).toBe(true); confirm.click(); http.expectNone(r => r.method === 'DELETE');
    req.flush({ detail: 'datos privados' }, { status: 500, statusText: 'Error' }); harness.detectChanges(); expect(root().querySelector('dialog [role="alert"]')).not.toBeNull(); expect(root().textContent).not.toContain('datos privados'); expect(confirm.disabled).toBe(false);
    root().querySelector<HTMLButtonElement>('dialog button[autofocus]')!.click(); harness.detectChanges(); expect(root().querySelector('dialog')).toBeNull();
  });
});
