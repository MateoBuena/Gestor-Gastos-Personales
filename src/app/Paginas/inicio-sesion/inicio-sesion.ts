import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../Services/auth.service';

// Configuración independiente y recursos visuales del inicio de sesión.
@Component({
  selector: 'app-inicio-sesion',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './inicio-sesion.html',
  styleUrl: './inicio-sesion.css',
})
export class InicioSesion {
  // Dependencias para el formulario, la autenticación y su ciclo de vida.
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  // El inicio de sesión valida presencia y formato sin imponer una política de contraseña.
  protected readonly formulario = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });
  protected readonly enviando = signal(false);
  protected readonly errorGeneral = signal('');

  // Los parámetros solo determinan los avisos visibles en la pantalla.
  protected readonly registroExitoso =
    this.route.snapshot.queryParamMap.get('registro') === 'exitoso';
  protected readonly sesionExpirada =
    this.route.snapshot.queryParamMap.get('sesion') === 'expirada';

  // Accesos a los controles utilizados por la plantilla.
  protected get email() {
    return this.formulario.controls.email;
  }
  protected get password() {
    return this.formulario.controls.password;
  }

  // Evita solicitudes duplicadas y valida los datos antes de enviarlos.
  protected ingresar(): void {
    if (this.enviando()) return;
    this.email.setValue(this.email.value.trim());
    this.formulario.markAllAsTouched();
    this.errorGeneral.set('');
    if (this.formulario.invalid) return;

    this.enviando.set(true);
    // La destrucción cancela la suscripción y libera el estado de envío.
    this.auth
      .iniciarSesion(this.formulario.getRawValue())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.enviando.set(false)),
      )
      .subscribe({
        next: () => {
          // Se limpian las credenciales y se sustituye la pantalla en el historial.
          this.formulario.reset();
          void this.router.navigate(['/panel'], { replaceUrl: true });
        },
        error: (error: unknown) => this.manejarError(error),
      });
  }

  // Se muestran mensajes conocidos sin exponer contenido arbitrario del servidor.
  private manejarError(error: unknown): void {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.errorGeneral.set('Correo o contraseña incorrectos.');
        return;
      }
      if (error.status === 400 || error.status === 422) {
        this.errorGeneral.set('Revisá los datos ingresados.');
        return;
      }
      if (error.status === 0) {
        this.errorGeneral.set('No se pudo conectar con el servidor. Revisá tu conexión.');
        return;
      }
      if (error.status === 429) {
        this.errorGeneral.set('Demasiados intentos. Esperá un momento y volvé a intentarlo.');
        return;
      }
    }
    this.errorGeneral.set('No se pudo iniciar sesión. Intentá nuevamente.');
  }
}
