import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { Categoria } from '../../Models/categoria.models';
import { AuthService } from '../../Services/auth.service';
import { CategoriasService } from '../../Services/categorias.service';
import { mensajeErrorApi } from '../../Utils/mensaje-error-api';
import { nombreCategoriaValidator } from '../../Validators/categoria.validators';

@Component({
  selector: 'app-categorias',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './categorias.html',
  styleUrl: './categorias.css',
})
export class Categorias {
  // Dependencias y sesión que originó la página.
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(CategoriasService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly usuarioInicial = this.auth.usuario()?.id;

  // Formularios y estados de consulta y operaciones.
  protected readonly crearForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100), nombreCategoriaValidator]],
    type: this.fb.nonNullable.control<Categoria['type']>(2, Validators.required),
  });
  protected readonly editarForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100), nombreCategoriaValidator]],
  });
  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly editando = signal<Categoria | null>(null);
  protected readonly cargando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly errorCarga = signal('');
  protected readonly errorOperacion = signal('');
  protected readonly aviso = signal('');
  protected readonly categoriasOrdenadas = computed(() => [...this.categorias()].sort((a, b) =>
    a.type - b.type || Number(a.isArchived) - Number(b.isArchived) || a.name.localeCompare(b.name, 'es-AR')));
  protected readonly bloqueado = computed(() => this.cargando() || this.enviando() || !!this.errorCarga() || this.auth.usuario()?.id !== this.usuarioInicial);

  // Carga inicial y limpieza al cambiar de identidad.
  constructor() {
    this.cargar();
    effect(() => {
      if (this.auth.usuario()?.id === this.usuarioInicial) return;
      this.categorias.set([]);
      this.editando.set(null);
      this.cargando.set(false);
      this.enviando.set(false);
      this.errorCarga.set('');
      this.errorOperacion.set('');
      this.aviso.set('');
      this.crearForm.reset();
      this.editarForm.reset();
      this.crearForm.disable();
      this.editarForm.disable();
      void this.router.navigate(['/panel'], { replaceUrl: true });
    });
  }

  // Recupera también las categorías archivadas.
  protected cargar(): void {
    if (this.cargando() || this.enviando() || this.auth.usuario()?.id !== this.usuarioInicial) return;
    this.errorCarga.set('');
    this.cargando.set(true);
    this.api.obtenerTodas().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.cargando.set(false))).subscribe({
      next: categorias => this.categorias.set(categorias),
      error: error => this.errorCarga.set(mensajeErrorApi(error)),
    });
  }

  // Crea una categoría conservando el tipo devuelto.
  protected crear(): void {
    this.crearForm.markAllAsTouched();
    if (this.crearForm.invalid || this.bloqueado()) return;
    this.ejecutar(this.api.crear(this.crearForm.getRawValue()), categoria => {
      this.upsert(categoria);
      this.crearForm.reset({ name: '', type: categoria.type });
      this.aviso.set('Categoría creada.');
    });
  }

  // Prepara la edición de una categoría.
  protected comenzarEdicion(categoria: Categoria): void {
    if (this.bloqueado()) return;
    this.editando.set(categoria);
    this.editarForm.reset({ name: categoria.name });
    this.errorOperacion.set('');
    this.aviso.set('');
  }

  // Cancela la edición cuando no hay un envío en curso.
  protected cancelarEdicion(): void {
    if (this.enviando()) return;
    this.editando.set(null);
    this.editarForm.reset();
    this.errorOperacion.set('');
  }

  // Guarda el nombre actualizado.
  protected renombrar(): void {
    this.editarForm.markAllAsTouched();
    const categoria = this.editando();
    if (!categoria || this.editarForm.invalid || this.bloqueado()) return;
    this.ejecutar(this.api.renombrar(categoria.id, this.editarForm.getRawValue()), actualizada => {
      this.upsert(actualizada);
      this.editando.set(null);
      this.editarForm.reset();
      this.aviso.set('Categoría renombrada.');
    });
  }

  // Archiva sin eliminar la fila ni sus movimientos.
  protected archivar(categoria: Categoria): void {
    if (categoria.isArchived || this.bloqueado()) return;
    this.ejecutar(this.api.archivar(categoria.id), () => {
      this.categorias.update(lista => lista.map(item => item.id === categoria.id ? { ...item, isArchived: true } : item));
      this.aviso.set('Categoría archivada. Sus movimientos se conservan.');
    });
  }

  // Identifica la acción para lectores de pantalla.
  protected etiquetaAccion(accion: 'Renombrar' | 'Archivar', categoria: Categoria): string {
    return `${accion} categoría ${categoria.name} de ${categoria.type === 1 ? 'ingreso' : 'egreso'}`;
  }

  // Sustituye o incorpora la respuesta del servidor.
  private upsert(categoria: Categoria): void {
    this.categorias.update(lista => [...lista.filter(item => item.id !== categoria.id), categoria]);
  }

  // Centraliza el estado y los errores sin reintentos automáticos.
  private ejecutar<T>(operacion: Observable<T>, onSuccess: (valor: T) => void): void {
    if (this.bloqueado()) return;
    this.enviando.set(true);
    this.errorOperacion.set('');
    this.aviso.set('');
    operacion.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.enviando.set(false))).subscribe({
      next: onSuccess,
      error: error => this.errorOperacion.set(this.describirError(error)),
    });
  }

  // Explica los conflictos y los resultados que requieren actualizar la lista.
  private describirError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 409) return 'Ya existe una categoría con ese nombre y tipo, incluso si está archivada.';
      if (error.status === 400) return 'Revisá el nombre y el tipo de la categoría.';
      if (error.status === 404) return 'La categoría ya no está disponible. Cancelá la edición y actualizá la lista.';
      if (error.status === 0) return 'No se pudo confirmar el resultado. Actualizá la lista antes de volver a intentar.';
    }
    return mensajeErrorApi(error);
  }
}
