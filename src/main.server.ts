import { BootstrapContext, bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/Componentes/app/app';
import { config } from './app/Configuracion/app.config.server';

const bootstrap = (context: BootstrapContext) =>
    bootstrapApplication(App, config, context);

export default bootstrap;
