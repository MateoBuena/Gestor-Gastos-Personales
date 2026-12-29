import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Categorias } from '../../Paginas/categorias/categorias';
import { AuthService } from '../../Services/auth.service';
import { CategoriasService } from '../../Services/categorias.service';
import { authInterceptor } from '../../Interceptors/auth.interceptor';

describe('HU-08: integración de la página y gestión de categorías', () => {
  let fixture: ComponentFixture<Categorias>; let http: HttpTestingController; let auth: AuthService;
  const items = [
    { id: 'ingreso', name: 'Sueldo', type: 1, isArchived: false },
    { id: 'egreso', name: 'Viajes', type: 2, isArchived: false },
    { id: 'archivada', name: 'Histórica', type: 2, isArchived: true },
  ];
  function login(id = 'a') {
    auth.iniciarSesion({ email: `${id}@example.com`, password: 'Clave1!' }).subscribe();
    http.expectOne('/api/auth/login').flush({ accessToken: `token-${id}`, expiresAtUtc: new Date(Date.now() + 3600000).toISOString(), user: { id, email: `${id}@example.com` } });
  }
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Categorias], providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])] }).compileComponents();
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthService); vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true); login();
    fixture = TestBed.createComponent(Categorias); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });
  function root(): HTMLElement { return fixture.nativeElement; }
  function input(id: string, value: string) { const el = root().querySelector(`#${id}`) as HTMLInputElement; el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges(); }
  function value(id: string): string { return (root().querySelector(`#${id}`) as HTMLInputElement).value; }
  function load() { http.expectOne('/api/categorias').flush(items); fixture.detectChanges(); }
  function submit(edit = false) { root().querySelectorAll('form')[edit ? 1 : 0].dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); fixture.detectChanges(); }
  function click(label: string) { Array.from(root().querySelectorAll('button')).find(b => b.textContent?.trim() === label)!.click(); fixture.detectChanges(); }
  function action(id: string, label: string) { const row = Array.from(root().querySelectorAll('tbody tr')).find(r => r.textContent?.includes(items.find(i => i.id === id)!.name))!; Array.from(row.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!.click(); fixture.detectChanges(); }

  it('muestra carga y diferencia tipo y estado sin ocultar archivadas', () => {
    expect(root().textContent).toContain('Cargando categorías'); load(); const rows = Array.from(root().querySelectorAll('tbody tr')).map(r => r.textContent!);
    expect(rows).toHaveLength(3); expect(rows[0]).toContain('Ingreso'); expect(rows[1]).toContain('Egreso'); expect(rows[2]).toContain('Archivada');
    expect(root().querySelector('button[aria-label="Renombrar categoría Sueldo de ingreso"]')).not.toBeNull();
  });
  it.each(['', '   ', 'x'.repeat(101)])('un nombre de creación inválido no hace HTTP: %s', name => {
    load(); input('nombre-nuevo', name); submit(); http.expectNone(r => r.method === 'POST'); expect(root().querySelector('#nombre-nuevo')!.getAttribute('aria-invalid')).toBe('true');
  });
  it.each([0, 1])('crea una categoría del tipo elegido (opción %s)', index => {
    load(); input('nombre-nuevo', '  Nueva  '); const type = root().querySelector('#tipo-nuevo') as HTMLSelectElement; type.selectedIndex = index; type.dispatchEvent(new Event('change', { bubbles: true })); submit();
    const req = http.expectOne('/api/categorias'); expect(req.request.method).toBe('POST'); expect(req.request.headers.get('Authorization')).toBe('Bearer token-a'); expect(req.request.body).toEqual({ name: 'Nueva', type: index + 1 });
    req.flush({ id: 'nueva', name: 'Nueva confirmada', type: index + 1, isArchived: false }, { status: 201, statusText: 'Created' }); fixture.detectChanges();
    expect(root().textContent).toContain('Nueva confirmada'); expect(value('nombre-nuevo')).toBe(''); expect(TestBed.inject(CategoriasService).cambios()).toBe(1);
  });
  it('un duplicado al crear conserva nombre y tipo sin repetir automáticamente', () => {
    load(); input('nombre-nuevo', ' sueldo '); submit(); http.expectOne('/api/categorias').flush({ errors: { Name: ['secreto'] } }, { status: 409, statusText: 'Conflict' }); fixture.detectChanges();
    expect(value('nombre-nuevo')).toBe(' sueldo '); expect(root().textContent).toContain('incluso si está archivada'); expect(root().textContent).not.toContain('secreto'); http.expectNone(r => r.method === 'POST');
  });
  it('un duplicado al renombrar conserva el formulario y la fila original', () => {
    load(); action('egreso', 'Renombrar'); expect(value('nombre-editado')).toBe('Viajes'); input('nombre-editado', 'Histórica'); submit(true);
    http.expectOne('/api/categorias/egreso').flush({}, { status: 409, statusText: 'Conflict' }); fixture.detectChanges(); expect(value('nombre-editado')).toBe('Histórica'); expect(root().querySelector('tbody')!.textContent).toContain('Viajes');
  });
  it('renombra una archivada conservando estado e ID sin duplicar filas', () => {
    load(); action('archivada', 'Renombrar'); input('nombre-editado', '  Historia corregida  '); submit(true);
    const req = http.expectOne('/api/categorias/archivada'); expect(req.request.method).toBe('PUT'); expect(req.request.body).toEqual({ name: 'Historia corregida' });
    req.flush({ ...items[2], name: 'Historia corregida' }); fixture.detectChanges(); expect(root().querySelectorAll('tbody tr')).toHaveLength(3);
    const row = Array.from(root().querySelectorAll('tbody tr')).find(r => r.textContent?.includes('Historia corregida'))!; expect(row.textContent).toContain('Archivada'); expect(root().querySelector('#nombre-editado')).toBeNull();
  });
  it('cancelar edición no envía PUT y conserva el nombre de la fila', () => {
    load(); action('egreso', 'Renombrar'); input('nombre-editado', 'No guardar'); click('Cancelar'); http.expectNone(r => r.method === 'PUT'); expect(root().querySelector('#nombre-editado')).toBeNull(); expect(root().querySelector('tbody')!.textContent).toContain('Viajes');
  });
  it('archivar conserva la fila y elimina solo su acción de archivo', () => {
    load(); action('egreso', 'Archivar'); const req = http.expectOne('/api/categorias/egreso/archivar'); expect(req.request.method).toBe('PATCH'); req.flush(null, { status: 204, statusText: 'No Content' }); fixture.detectChanges();
    const row = Array.from(root().querySelectorAll('tbody tr')).find(r => r.textContent?.includes('Viajes'))!; expect(row.textContent).toContain('Archivada'); expect(row.textContent).not.toContain('Archivar'); expect(row.textContent).toContain('Renombrar'); expect(root().textContent).toContain('Sus movimientos se conservan');
  });
  it('evita envíos repetidos y deshabilita acciones mientras espera', () => {
    load(); input('nombre-nuevo', 'Nueva'); submit(); const req = http.expectOne('/api/categorias'); expect((root().querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
    submit(); http.expectNone(r => r.method === 'POST'); req.flush({ id: 'nueva', name: 'Nueva', type: 2, isArchived: false });
  });
  it.each([400, 404, 500])('un error %s de renombrado mantiene datos y no cambia la fila', status => {
    load(); action('egreso', 'Renombrar'); input('nombre-editado', 'No perder'); submit(true); http.expectOne('/api/categorias/egreso').flush({ detail: 'secreto' }, { status, statusText: 'Error' }); fixture.detectChanges();
    expect(value('nombre-editado')).toBe('No perder'); expect(root().querySelector('tbody')!.textContent).toContain('Viajes'); expect(root().textContent).not.toContain('secreto'); expect(TestBed.inject(CategoriasService).cambios()).toBe(0);
  });
  it('un fallo de archivo mantiene la categoría activa', () => {
    load(); action('egreso', 'Archivar'); http.expectOne('/api/categorias/egreso/archivar').flush({}, { status: 404, statusText: 'Not Found' }); fixture.detectChanges();
    const row = Array.from(root().querySelectorAll('tbody tr')).find(r => r.textContent?.includes('Viajes'))!; expect(row.textContent).toContain('Activa'); expect(row.textContent).toContain('Archivar');
  });
  it('un error de red advierte resultado incierto y conserva el nombre', () => {
    load(); input('nombre-nuevo', 'No perder'); submit(); http.expectOne('/api/categorias').error(new ProgressEvent('error')); fixture.detectChanges(); expect(root().textContent).toContain('No se pudo confirmar el resultado'); expect(value('nombre-nuevo')).toBe('No perder');
  });
  it('muestra error de carga, bloquea acciones y permite actualizar', () => {
    http.expectOne('/api/categorias').flush({}, { status: 500, statusText: 'Error' }); fixture.detectChanges(); expect(root().querySelector('[role="alert"]')).not.toBeNull();
    click('Actualizar listado'); http.expectOne('/api/categorias').flush(items); fixture.detectChanges(); expect(root().querySelectorAll('tbody tr')).toHaveLength(3);
  });
  it('muestra estado vacío sin categorías', () => { http.expectOne('/api/categorias').flush([]); fixture.detectChanges(); expect(root().textContent).toContain('No hay categorías registradas'); });
  it('un GET 401 informa sesión inválida sin mostrar el cuerpo del servidor', () => {
    http.expectOne('/api/categorias').flush({ detail: 'secreto' }, { status: 401, statusText: 'Unauthorized' }); fixture.detectChanges(); expect(auth.usuario()).toBeNull(); expect(root().textContent).not.toContain('secreto'); expect(TestBed.inject(Router).navigate).toHaveBeenCalled();
  });
  it('cambiar de cuenta limpia datos y descarta un resultado de escritura anterior', () => {
    load(); input('nombre-nuevo', 'Privada A'); submit(); const pending = http.expectOne('/api/categorias'); login('b'); fixture.detectChanges(); pending.flush({ id: 'privada-a', name: 'Privada A', type: 2, isArchived: false }); fixture.detectChanges();
    expect(root().querySelector('tbody')).toBeNull(); expect(value('nombre-nuevo')).toBe(''); expect(root().textContent).not.toContain('Privada A'); expect(TestBed.inject(CategoriasService).cambios()).toBe(0);
  });
  it('destruir la página cancela la operación pendiente', () => {
    load(); input('nombre-nuevo', 'Nueva'); submit(); const req = http.expectOne('/api/categorias'); fixture.destroy(); expect(req.cancelled).toBe(true);
  });
});
