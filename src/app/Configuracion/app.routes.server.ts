import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    // Las pantallas de la aplicación se renderizan en el navegador para evitar
    // prerenderizar datos privados. Esto no reemplaza la autorización de la API.
    renderMode: RenderMode.Client,
  },
];
