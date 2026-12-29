import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../Services/auth.service';
import { InicioSesion } from '../../Paginas/inicio-sesion/inicio-sesion';

describe('HU-02: formulario de inicio de sesión', () => {
  let fixture: ComponentFixture<InicioSesion>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InicioSesion],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ sesion: 'expirada' }) } } }],
    }).compileComponents();
    fixture = TestBed.createComponent(InicioSesion);
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });
  function input(id: string): HTMLInputElement { return fixture.nativeElement.querySelector(`#${id}`); }
  function fill(email = 'persona@example.com', password = 'Clave1!') {
    for (const [id, value] of Object.entries({ email, password })) {
      input(id).value = value;
      input(id).dispatchEvent(new Event('input', { bubbles: true }));
    }
    fixture.detectChanges();
  }
  function submit() {
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }
  it('muestra el aviso de sesión expirada', () => expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Tu sesión venció'));
  it('valida campos obligatorios sin enviar HTTP', () => {
    submit();
    http.expectNone('/api/auth/login');
    expect(fixture.nativeElement.querySelector('#email-error').textContent).toContain('Ingresá tu correo');
    expect(fixture.nativeElement.querySelector('#password-error').textContent).toContain('Ingresá tu contraseña');
    expect(input('email').getAttribute('aria-invalid')).toBe('true');
  });
  it('rechaza un correo inválido', () => {
    fill('invalido'); submit();
    http.expectNone('/api/auth/login');
    expect(fixture.nativeElement.querySelector('#email-error').textContent).toContain('válido');
  });
  it('recorta el correo, conserva la contraseña y evita envíos repetidos', () => {
    fill('  persona@example.com  ', ' clave '); submit();
    const req = http.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'persona@example.com', password: ' clave ' });
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('form').getAttribute('aria-busy')).toBe('true');
    submit(); http.expectNone('/api/auth/login');
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
  });
  it('al autenticar limpia credenciales y abre el panel', () => {
    fill(); submit();
    http.expectOne('/api/auth/login').flush({ accessToken: 'token', expiresAtUtc: new Date(Date.now() + 3_600_000).toISOString(), user: { id: 'a', email: 'persona@example.com' } });
    fixture.detectChanges();
    expect(input('email').value).toBe('');
    expect(input('password').value).toBe('');
    expect(navigate).toHaveBeenCalledWith(['/panel'], { replaceUrl: true });
    expect(TestBed.inject(AuthService).obtenerToken()).toBe('token');
  });
  it.each([
    [400, 'Revisá los datos'], [401, 'Correo o contraseña incorrectos'],
    [422, 'Revisá los datos'], [429, 'Demasiados intentos'], [500, 'No se pudo iniciar sesión'],
  ])('informa HTTP %s y conserva los datos para reintentar', (status, message) => {
    fill(); submit();
    http.expectOne('/api/auth/login').flush({ detail: 'información interna sensible' }, { status, statusText: 'Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(message);
    expect(fixture.nativeElement.textContent).not.toContain('información interna sensible');
    expect(input('email').value).toBe('persona@example.com');
    expect(input('password').value).toBe('Clave1!');
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
  it('informa un fallo de red y permite reintentar', () => {
    fill(); submit();
    http.expectOne('/api/auth/login').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('conectar con el servidor');
    submit();
    http.expectOne('/api/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
  });
  it('al abandonar la pantalla cancela la solicitud pendiente', () => {
    fill(); submit();
    const req = http.expectOne('/api/auth/login');
    fixture.destroy();
    expect(req.cancelled).toBe(true);
    expect(TestBed.inject(AuthService).obtenerToken()).toBeNull();
  });
});
