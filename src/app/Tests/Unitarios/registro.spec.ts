import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Registro } from '../../Paginas/registro/registro';

describe('Registro', () => {
  let fixture: ComponentFixture<Registro>;
  let http: HttpTestingController;
  let router: Router;

  // Configuración con el servicio y el cliente HTTP reales.
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Registro],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(Registro);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  // Ayudantes que interactúan con el formulario como una persona usuaria.
  function campo(id: string): HTMLInputElement {
    return fixture.nativeElement.querySelector(`#${id}`) as HTMLInputElement;
  }

  function escribir(id: string, valor: string): void {
    const input = campo(id);
    input.value = valor;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function completar(email = 'persona@ejemplo.com', password = 'Clave1!'): void {
    escribir('email', email);
    escribir('password', password);
  }

  function enviar(): void {
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  function texto(selector: string): string {
    return (fixture.nativeElement.querySelector(selector)?.textContent ?? '').trim();
  }

  // Validación local y contrato de la solicitud.
  it('muestra errores sin enviar el formulario vacío', () => {
    enviar();
    http.expectNone('/api/auth/register');
    expect(texto('#email-error')).toContain('Ingresá tu correo electrónico');
    expect(texto('#password-error')).toContain('Ingresá una contraseña');
  });

  it('rechaza un correo inválido y una contraseña débil sin petición', () => {
    completar('correo-invalido', 'abc');
    enviar();
    http.expectNone('/api/auth/register');
    expect(texto('#email-error')).toContain('válido');
    expect(texto('#password-error')).toContain('al menos 6 caracteres');
  });

  it('recorta el correo y envía el JSON esperado', () => {
    completar('  persona@ejemplo.com  ', 'Clave1!');
    enviar();
    const req = http.expectOne('/api/auth/register');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'persona@ejemplo.com', password: 'Clave1!' });
    req.flush(null, { status: 500, statusText: 'Error' });
  });

  it('bloquea controles y evita un segundo envío mientras espera', () => {
    completar();
    enviar();
    const req = http.expectOne('/api/auth/register');
    expect((fixture.nativeElement.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
    expect((fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    enviar();
    http.expectNone('/api/auth/register');
    req.flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(false);
  });

  it('navega al inicio de sesión después de una respuesta 201', () => {
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    completar();
    enviar();
    http.expectOne('/api/auth/register').flush(null, { status: 201, statusText: 'Created' });
    expect(navegar).toHaveBeenCalledWith(['/iniciar-sesion'], { queryParams: { registro: 'exitoso' } });
  });

  // Respuestas del servidor y recuperación tras errores.
  it('conserva los datos ante 409 y permite corregir y reintentar', () => {
    completar();
    enviar();
    http.expectOne('/api/auth/register').flush({}, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(texto('#email-error')).toContain('correo ya está en uso');
    expect(campo('email').value).toBe('persona@ejemplo.com');
    expect(campo('password').value).toBe('Clave1!');
    escribir('email', 'otro@ejemplo.com');
    enviar();
    const reintento = http.expectOne('/api/auth/register');
    expect(reintento.request.body).toEqual({ email: 'otro@ejemplo.com', password: 'Clave1!' });
    reintento.flush(null, { status: 500, statusText: 'Error' });
  });

  it('interpreta DuplicateEmail en una respuesta 400', () => {
    completar();
    enviar();
    http.expectOne('/api/auth/register').flush({ errors: { DuplicateEmail: ['mensaje arbitrario'] } }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(texto('#email-error')).toContain('correo ya está en uso');
  });

  it('traduce PasswordRequiresUpper sin mostrar texto arbitrario', () => {
    completar();
    enviar();
    http.expectOne('/api/auth/register').flush({ errors: { PasswordRequiresUpper: ['texto arbitrario del servidor'] } }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(texto('.error-general')).toContain('letra mayúscula');
    expect(fixture.nativeElement.textContent).not.toContain('texto arbitrario del servidor');
  });

  it.each([null, 'incorrecto', { errors: 'incorrecto' }, { errors: { constructor: [] } }])(
    'maneja sin errores una respuesta 400 malformada: %s', (cuerpo) => {
      completar();
      enviar();
      http.expectOne('/api/auth/register').flush(cuerpo, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(texto('.error-general')).toContain('No se pudo completar el registro');
    },
  );

  it('informa un problema de conexión para el estado 0', () => {
    completar();
    enviar();
    http.expectOne('/api/auth/register').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(texto('.error-general')).toContain('conectar con el servidor');
  });

  it('muestra un error genérico para 500 y conserva los datos', () => {
    completar();
    enviar();
    http.expectOne('/api/auth/register').flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(texto('.error-general')).toContain('No se pudo completar el registro');
    expect(campo('email').value).toBe('persona@ejemplo.com');
    expect(campo('password').value).toBe('Clave1!');
  });

  it('informa cuando hay demasiados intentos', () => {
    completar();
    enviar();
    http.expectOne('/api/auth/register').flush({}, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(texto('.error-general')).toContain('Demasiados intentos');
  });
});
