import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../Configuracion/app.routes';
import { authInterceptor } from '../../Interceptors/auth.interceptor';
import { AuthService } from '../../Services/auth.service';
import { RevisionBalanceService } from '../../Services/revision-balance.service';
import { normalizarSaldoReal } from '../../Utils/balance-financiero';

describe('HU-16: balance → revisión → corrección → nueva comparación con router real', () => {
  let harness: RouterTestingHarness; let http: HttpTestingController;
  let dialogDescriptor: PropertyDescriptor | undefined;
  const incomeCategory = '11111111-1111-1111-1111-111111111111';
  const expenseCategory = '22222222-2222-2222-2222-222222222222';
  const categories = [{ id: incomeCategory, name: 'Sueldo', type: 1, isArchived: false }, { id: expenseCategory, name: 'Alimentación', type: 2, isArchived: false }];
  const movement = (id: string, type: number, amount: number, date: string) => ({ id, type, categoryId: type === 1 ? incomeCategory : expenseCategory, categoryName: type === 1 ? 'Sueldo' : 'Alimentación', fecha: date, descripcion: id,
    importeOriginal: amount, moneda: 1, importeArs: amount, cotizacionAplicada: null, fechaActualizacionFuenteUtc: null, convertidoEnUtc: null, createdAtUtc: '2026-12-15T12:00:00Z', updatedAtUtc: '2026-12-15T12:00:00Z' });
  const rows = [movement('expense', 2, 40000, '2000-01-03'), movement('income', 1, 100000, '2000-01-01'), movement('old', 1, 50000, '1999-12-31')];
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-23T15:00:00Z'));
    dialogDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter(routes)] });
    http = TestBed.inject(HttpTestingController); login(); harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/balance?fechaDesde=2000-01-02&type=2&categoryId=anterior&pagina=8');
    input('balance-corte', '2000-01-03'); input('balance-saldo', '108000'); submit(); compareResponse(110000);
  });
  afterEach(() => {
    harness.fixture.destroy(); http.verify(); vi.restoreAllMocks(); vi.useRealTimers();
    if (dialogDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', dialogDescriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  });
  function login(id = 'a', token = `token-${id}`) {
    TestBed.inject(AuthService).iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: token, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  function root(): HTMLElement { return harness.routeNativeElement!; }
  function input(id: string, value: string) { const el = root().querySelector<HTMLInputElement>(`#${id}`)!; el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); harness.detectChanges(); }
  function submit() { root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); harness.detectChanges(); }
  function compareResponse(capital: number) {
    const req = http.expectOne('/api/balance/verificar');
    expect(JSON.parse(req.request.body)).toEqual({ fechaCorte: '2000-01-03', saldoRealArs: 108000 });
    req.flush(`{"fechaCorte":"2000-01-03","ingresosArs":150000,"egresosArs":${150000 - capital},"capitalRegistradoArs":${capital},"saldoRealArs":108000.00,"diferenciaArs":${108000 - capital}}`); harness.detectChanges();
  }
  function listResponse(deleted = false) {
    const req = http.expectOne(r => r.url === '/api/movimientos');
    expect(req.request.params.get('fechaHasta')).toBe('2000-01-03'); expect(req.request.params.has('fechaDesde')).toBe(false); expect(req.request.params.has('type')).toBe(false); expect(req.request.params.has('categoryId')).toBe(false);
    req.flush(JSON.stringify({ registros: deleted ? rows.slice(1) : rows, pagina: 1, tamanioPagina: 20, totalRegistros: deleted ? 2 : 3, totalPaginas: 1, totalArs: deleted ? 150000 : 190000, ingresosArs: 150000, egresosArs: deleted ? 0 : 40000, resultadoArs: deleted ? 150000 : 110000 })); harness.detectChanges(); return req;
  }
  async function review() {
    Array.from(root().querySelectorAll('button')).find(button => button.textContent!.trim() === 'Revisar movimientos hasta el corte')!.click(); await harness.fixture.whenStable();
    http.expectOne('/api/categorias').flush(categories); return listResponse();
  }
  async function link(selector: string) { root().querySelector<HTMLAnchorElement>(selector)!.click(); await harness.fixture.whenStable(); harness.detectChanges(); }
  async function back() {
    await link('a[href="/balance"]'); expect(root().querySelector<HTMLInputElement>('#balance-corte')!.value).toBe('2000-01-03');
    expect(normalizarSaldoReal(root().querySelector<HTMLInputElement>('#balance-saldo')!.value)).toBe('108000.00'); expect(root().querySelector('dl')).toBeNull();
    expect(root().textContent).toContain('Volvé a comparar'); http.expectNone('/api/balance/verificar');
  }

  it('abre revisión únicamente hasta el corte y muestra el movimiento de 1999 sin heredar filtros del panel', async () => {
    const req = await review(); expect(req.request.params.get('pagina')).toBe('1'); expect(req.request.params.get('tamanioPagina')).toBe('20');
    const query = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams;
    expect(Object.keys(query).sort()).toEqual(['fechaHasta', 'pagina', 'tamanioPagina']); expect(query['fechaHasta']).toBe('2000-01-03');
    expect(root().querySelector<HTMLInputElement>('#fechaDesde')!.value).toBe(''); expect(root().querySelector('tbody')!.textContent).toContain('31/12/1999');
    expect(root().querySelector<HTMLSelectElement>('#categoria')!.value).toBe(''); expect(root().textContent).toContain('Volver al balance');
    expect(TestBed.inject(RevisionBalanceService).obtener()).toEqual({ fechaCorte: '2000-01-03', saldoRealArs: '108000.00' });
  });
  it('volver sin corregir conserva formulario pero no reutiliza el resultado ni compara automáticamente', async () => {
    await review(); await back(); submit(); compareResponse(110000); expect(root().querySelector('.diferencia')!.textContent).toContain('-2.000,00');
    expect(TestBed.inject(Router).url).toBe('/balance'); expect(root().textContent).toContain('Esta comparación no genera ajustes ni historial');
  });
  it.each(['crear', 'editar', 'eliminar'])('permite %s explícitamente y repetir comparación con corte/saldo originales y resultado nuevo', async operation => {
    await review();
    if (operation === 'crear') {
      await link('a[href^="/movimientos/nuevo"]'); http.expectOne('/api/categorias').flush(categories); harness.detectChanges();
      input('importe', '2000'); input('fecha', '2000-01-03'); const select = root().querySelector<HTMLSelectElement>('#categoria')!;
      select.value = expenseCategory; select.dispatchEvent(new Event('change', { bubbles: true })); harness.detectChanges(); submit();
      const post = http.expectOne('/api/movimientos'); expect(post.request.method).toBe('POST'); expect(JSON.parse(post.request.body).importeOriginal).toBe(2000); post.flush(JSON.stringify(movement('new', 2, 2000, '2000-01-03'))); harness.detectChanges();
    } else if (operation === 'editar') {
      await link('a[href*="/expense/editar"]'); http.expectOne('/api/categorias').flush(categories); http.expectOne('/api/movimientos/expense').flush(JSON.stringify(rows[0])); harness.detectChanges();
      input('importe', '42000'); submit(); const put = http.expectOne('/api/movimientos/expense'); expect(put.request.method).toBe('PUT'); expect(JSON.parse(put.request.body).importeOriginal).toBe(42000);
      put.flush(JSON.stringify(movement('expense', 2, 42000, '2000-01-03'))); harness.detectChanges();
    } else {
      root().querySelector<HTMLButtonElement>('.botonEliminar')!.click(); harness.detectChanges(); await harness.fixture.whenStable(); http.expectNone(r => r.method === 'DELETE');
      root().querySelector<HTMLButtonElement>('dialog .peligro')!.click(); harness.detectChanges(); const remove = http.expectOne('/api/movimientos/expense'); expect(remove.request.method).toBe('DELETE'); remove.flush(null); harness.detectChanges(); listResponse(true);
    }
    await back(); submit(); compareResponse(operation === 'eliminar' ? 150000 : 108000);
    expect(root().querySelector('.diferencia')!.textContent).toContain(operation === 'eliminar' ? '-42.000,00' : 'ARS 0,00');
    if (operation !== 'eliminar') expect(root().textContent).toContain('Podrían existir omisiones que se compensen');
    http.expectNone(r => r.url === '/api/movimientos' && r.method === 'POST');
  });
  it('un formulario modificado durante una revisión activa vuelve con los valores nuevos sin guardar saldo en URL o Storage', async () => {
    await review(); await back(); const writes = vi.spyOn(Storage.prototype, 'setItem');
    input('balance-corte', '2000-02-01'); input('balance-saldo', '-19999999999999999.99');
    await harness.navigateByUrl('/movimientos/nuevo'); http.expectOne('/api/categorias').flush(categories); harness.detectChanges();
    await link('a[href="/balance"]'); expect(root().querySelector<HTMLInputElement>('#balance-corte')!.value).toBe('2000-02-01');
    expect(root().querySelector<HTMLInputElement>('#balance-saldo')!.value).toBe('-19999999999999999.99'); expect(root().querySelector('dl')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/balance'); expect(writes).not.toHaveBeenCalled(); http.expectNone('/api/balance/verificar');
  });
  it('sin revisión activa el listado no ofrece restaurar otro balance', async () => {
    await harness.navigateByUrl('/movimientos'); http.expectOne('/api/categorias').flush(categories);
    http.expectOne(r => r.url === '/api/movimientos').flush(JSON.stringify({ registros: [], pagina: 1, tamanioPagina: 20, totalRegistros: 0, totalPaginas: 0, totalArs: 0, ingresosArs: 0, egresosArs: 0, resultadoArs: 0 })); harness.detectChanges();
    expect(root().querySelector('a[href="/balance"]')).toBeNull(); expect(TestBed.inject(RevisionBalanceService).obtener()).toBeNull();
  });
  it.each(['a', 'b'])('nueva sesión del usuario %s no recupera corte/saldo de la revisión anterior', async id => {
    await review(); TestBed.inject(AuthService).cerrarSesion(); await harness.fixture.whenStable(); login(id, `token-nuevo-${id}`);
    await harness.navigateByUrl('/balance'); harness.detectChanges(); expect(root().querySelector<HTMLInputElement>('#balance-corte')!.value).toBe('2026-12-23');
    expect(root().querySelector<HTMLInputElement>('#balance-saldo')!.value).toBe(''); expect(root().querySelector('dl')).toBeNull(); expect(TestBed.inject(RevisionBalanceService).obtener()).toBeNull(); http.expectNone('/api/balance/verificar');
  });
  it('volver tras una corrección rechazada conserva parámetros y deja repetir sobre los datos sin cambios', async () => {
    await review(); await link('a[href*="/expense/editar"]'); http.expectOne('/api/categorias').flush(categories); http.expectOne('/api/movimientos/expense').flush(JSON.stringify(rows[0])); harness.detectChanges();
    input('importe', '42000'); submit(); http.expectOne('/api/movimientos/expense').flush('{}', { status: 500, statusText: 'Error' }); harness.detectChanges();
    expect(root().querySelector('[role="alert"]')).not.toBeNull(); await back(); submit(); compareResponse(110000); expect(root().querySelector('.diferencia')!.textContent).toContain('-2.000,00');
  });
  it.each([false, true])('cancelación/rechazo al abrir revisión se informa y permite reintentar (rechazo: %s)', async reject => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    if (reject) navigate.mockRejectedValueOnce(new Error('detalle privado')); else navigate.mockResolvedValueOnce(false);
    const button = Array.from(root().querySelectorAll('button')).find(el => el.textContent!.trim() === 'Revisar movimientos hasta el corte')!;
    button.click(); await harness.fixture.whenStable(); harness.detectChanges(); expect(root().textContent).toContain('No se pudo abrir la revisión'); expect(root().textContent).not.toContain('detalle privado');
    await review(); expect(navigate).toHaveBeenCalledTimes(2);
  });
  it('un fallo tardío de navegación de otra sesión no muestra un aviso obsoleto al usuario nuevo', async () => {
    let resolveNavigation!: (value: boolean) => void;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValueOnce(new Promise<boolean>(resolve => resolveNavigation = resolve));
    Array.from(root().querySelectorAll('button')).find(el => el.textContent!.trim() === 'Revisar movimientos hasta el corte')!.click();
    login('b'); harness.detectChanges(); expect(root().querySelector<HTMLInputElement>('#balance-saldo')!.value).toBe('');
    resolveNavigation(false); await harness.fixture.whenStable(); harness.detectChanges();
    expect(root().querySelector<HTMLInputElement>('#balance-saldo')!.value).toBe(''); expect(root().querySelector('dl')).toBeNull();
    expect(TestBed.inject(RevisionBalanceService).obtener()).toBeNull();
    expect(root().textContent).not.toContain('No se pudo abrir la revisión de movimientos.');
  });
  it('un rechazo tardío de navegación no contamina otra sesión', async () => {
    let rejectNavigation!: (reason: Error) => void;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValueOnce(new Promise<boolean>((_, reject) => rejectNavigation = reject));
    Array.from(root().querySelectorAll('button')).find(el => el.textContent!.trim() === 'Revisar movimientos hasta el corte')!.click();
    login('b'); harness.detectChanges(); rejectNavigation(new Error('detalle de la sesión anterior'));
    await harness.fixture.whenStable(); harness.detectChanges();
    expect(root().querySelector<HTMLInputElement>('#balance-saldo')!.value).toBe(''); expect(root().querySelector('[role="alert"]')).toBeNull();
    expect(TestBed.inject(RevisionBalanceService).obtener()).toBeNull();
  });
  it.each([false, true])('fallo tardío no muestra error tras editar el formulario (rechazo: %s)', async reject => {
    let resolveNavigation!: (value: boolean) => void; let rejectNavigation!: (reason: Error) => void;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValueOnce(new Promise<boolean>((resolve, fail) => { resolveNavigation = resolve; rejectNavigation = fail; }));
    Array.from(root().querySelectorAll('button')).find(el => el.textContent!.trim() === 'Revisar movimientos hasta el corte')!.click();
    input('balance-saldo', '109000');
    if (reject) rejectNavigation(new Error('detalle anterior')); else resolveNavigation(false);
    await harness.fixture.whenStable(); harness.detectChanges();
    expect(root().querySelector<HTMLInputElement>('#balance-saldo')!.value).toBe('109000'); expect(root().querySelector('dl')).toBeNull(); expect(root().querySelector('[role="alert"]')).toBeNull();
  });
  it.each([false, true])('fallo tardío no reemplaza una comparación nueva de la misma sesión (rechazo: %s)', async reject => {
    let resolveNavigation!: (value: boolean) => void; let rejectNavigation!: (reason: Error) => void;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValueOnce(new Promise<boolean>((resolve, fail) => { resolveNavigation = resolve; rejectNavigation = fail; }));
    Array.from(root().querySelectorAll('button')).find(el => el.textContent!.trim() === 'Revisar movimientos hasta el corte')!.click();
    submit(); compareResponse(108000);
    if (reject) rejectNavigation(new Error('detalle anterior')); else resolveNavigation(false);
    await harness.fixture.whenStable(); harness.detectChanges();
    expect(root().querySelector('.diferencia')!.textContent).toContain('ARS 0,00'); expect(root().querySelector('[role="alert"]')).toBeNull();
    expect(root().textContent).toContain('Podrían existir omisiones que se compensen');
  });
});
