import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { RegistroService } from '../../Services/registro.service';

// Configuración independiente y recursos visuales del registro.
@Component({
  selector: 'app-registro',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './registro.html',
  styleUrl: './registro.css',
})
export class Registro {
  // Dependencias para el formulario, la solicitud y su ciclo de vida.
  private readonly fb = inject(FormBuilder);
  private readonly servicio = inject(RegistroService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  // Validaciones locales según la política de contraseña de Identity.
  protected readonly formulario = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      [
        Validators.required,
        Validators.minLength(6),
        Validators.pattern(/^(?=.*\p{Lu})(?=.*\p{Ll})(?=.*\p{Nd})(?=.*[^\p{L}\p{N}\s]).+$/u),
      ],
    ],
  });
  // Estado visible durante el envío y ante errores generales.
  protected readonly enviando = signal(false);
  protected readonly errorGeneral = signal('');

  // Accesos a los controles utilizados por la plantilla.
  protected get email() {
    return this.formulario.controls.email;
  }
  protected get password() {
    return this.formulario.controls.password;
  }

  // Evita envíos duplicados y valida antes de solicitar el registro.
  protected registrar(): void {
    if (this.enviando()) return;
    this.email.setValue(this.email.value.trim());
    this.formulario.markAllAsTouched();
    this.errorGeneral.set('');
    if (this.formulario.invalid) return;

    this.enviando.set(true);
    // La destrucción cancela la suscripción y finalize libera el estado de envío.
    this.servicio
      .registrar(this.formulario.getRawValue())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.enviando.set(false)),
      )
      .subscribe({
        next: () => {
          // El registro exitoso vuelve al inicio de sesión con una confirmación.
          this.formulario.reset();
          void this.router.navigate(['/iniciar-sesion'], { queryParams: { registro: 'exitoso' } });
        },
        error: (error: unknown) => this.manejarError(error),
      });
  }

  // Solo se interpretan códigos conocidos; nunca se muestra texto arbitrario del servidor.
  private manejarError(error: unknown): void {
    if (!(error instanceof HttpErrorResponse)) {
      this.errorGeneral.set('No se pudo completar el registro. Intentá nuevamente.');
      return;
    }
    if (error.status === 0) {
      this.errorGeneral.set('No se pudo conectar con el servidor. Revisá tu conexión.');
      return;
    }
    if (error.status === 409) {
      this.marcarCorreoEnUso();
      return;
    }
    if (error.status === 429) {
      this.errorGeneral.set('Demasiados intentos. Esperá un momento y volvé a intentarlo.');
      return;
    }
    if (error.status === 400 || error.status === 422) {
      const codigos = this.obtenerCodigos(error.error);
      if (codigos.some((c) => /^(DuplicateEmail|DuplicateUserName)$/i.test(c))) {
        this.marcarCorreoEnUso();
        return;
      }
      const mensajes: Record<string, string> = {
        passwordtooshort: 'La contraseña debe tener al menos 6 caracteres.',
        passwordrequiresnonalphanumeric: 'La contraseña debe incluir un símbolo.',
        passwordrequiresdigit: 'La contraseña debe incluir un número.',
        passwordrequireslower: 'La contraseña debe incluir una letra minúscula.',
        passwordrequiresupper: 'La contraseña debe incluir una letra mayúscula.',
        passwordrequiresuniquechars: 'La contraseña debe incluir más caracteres diferentes.',
        invalidemail: 'Ingresá un correo electrónico válido.',
        invalidusername: 'Ingresá un correo electrónico válido.',
        email: 'Revisá el correo electrónico ingresado.',
        password: 'Revisá la contraseña ingresada.',
      };
      const conocidos = [
        ...new Set(
          codigos
            .map((codigo) => {
              const clave = codigo.toLowerCase();
              return Object.hasOwn(mensajes, clave) ? mensajes[clave] : undefined;
            })
            .filter((mensaje): mensaje is string => typeof mensaje === 'string'),
        ),
      ];
      if (conocidos.length) {
        this.errorGeneral.set(conocidos.join(' '));
        return;
      }
    }
    this.errorGeneral.set('No se pudo completar el registro. Intentá nuevamente.');
  }

  private marcarCorreoEnUso(): void {
    this.email.setErrors({ ...this.email.errors, correoEnUso: true });
    this.email.markAsTouched();
  }

  // Decodifica únicamente estructuras reconocidas sin confiar en el contenido recibido.
  private obtenerCodigos(cuerpo: unknown): string[] {
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return [];
    const datos = cuerpo as Record<string, unknown>;
    const codigos: string[] = [];
    if (typeof datos['code'] === 'string') codigos.push(datos['code']);
    const errores = datos['errors'];
    if (Array.isArray(errores)) {
      for (const entrada of errores) {
        if (entrada && typeof entrada === 'object' && typeof entrada.code === 'string') {
          codigos.push(entrada.code);
        }
      }
    } else if (errores && typeof errores === 'object') {
      for (const [campo, valor] of Object.entries(errores)) {
        codigos.push(campo);
        if (Array.isArray(valor)) {
          for (const entrada of valor) {
            if (typeof entrada === 'string') codigos.push(entrada);
            else if (entrada && typeof entrada === 'object' && typeof entrada.code === 'string')
              codigos.push(entrada.code);
          }
        }
      }
    }
    return codigos;
  }
}
