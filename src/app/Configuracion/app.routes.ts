import { Routes } from '@angular/router';
import { Registro } from '../Paginas/registro/registro';
import { InicioSesion } from '../Paginas/inicio-sesion/inicio-sesion';
import { Panel } from '../Paginas/panel/panel';
import { RegistroMovimiento } from '../Paginas/registro-movimiento/registro-movimiento';
import { ListadoMovimientos } from '../Paginas/listado-movimientos/listado-movimientos';
import { Categorias } from '../Paginas/categorias/categorias';
import { Balance } from '../Paginas/balance/balance';
import { authGuard, guestGuard } from '../Guards/auth.guard';

export const routes: Routes = [
  // El guard reserva el registro a quienes aún no iniciaron sesión.
  {
    path: 'registro',
    component: Registro,
    canActivate: [guestGuard],
    title: 'Crear una cuenta',
  },
  // El guard reserva el inicio de sesión a quienes aún no iniciaron sesión.
  {
    path: 'iniciar-sesion',
    component: InicioSesion,
    canActivate: [guestGuard],
    title: 'Iniciar sesión',
  },
  // El guard protege el panel y requiere una sesión activa.
  {
    path: 'panel',
    component: Panel,
    canActivate: [authGuard],
    title: 'Mi cuenta',
  },
  // HU04/HU09: la sesión protege esta ruta; la API también autoriza el acceso.
  {
    path: 'movimientos/nuevo',
    component: RegistroMovimiento,
    canActivate: [authGuard],
    title: 'Registrar movimiento',
  },
  // Se reutiliza el formulario; el backend valida el JWT y la pertenencia del ID.
  {
    path: 'movimientos/:id/editar',
    component: RegistroMovimiento,
    canActivate: [authGuard],
    title: 'Editar movimiento',
  },
  // HU05: solo los usuarios con sesión activa pueden consultar sus movimientos.
  {
    path: 'movimientos',
    component: ListadoMovimientos,
    canActivate: [authGuard],
    title: 'Mis movimientos',
  },
  // HU08: el guard protege el cliente y la API comprueba el propietario.
  {
    path: 'categorias',
    component: Categorias,
    canActivate: [authGuard],
    title: 'Mis categorías',
  },
  // HU15: el guard protege la navegación; el backend valida el JWT independientemente.
  {
    path: 'balance',
    component: Balance,
    canActivate: [authGuard],
    title: 'Balance general',
  },
  // La ruta raíz y las rutas desconocidas redirigen al inicio de sesión.
  { path: '', pathMatch: 'full', redirectTo: 'iniciar-sesion' },
  { path: '**', redirectTo: 'iniciar-sesion' },
];
