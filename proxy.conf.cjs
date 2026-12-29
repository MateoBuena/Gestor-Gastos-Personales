// Delega las solicitudes de la API al backend durante el desarrollo.
module.exports = {
  '/api/**': {
    // Puerto HTTPS configurado actualmente en launchSettings del backend.
    target: 'https://localhost:7153',
    // Solo para desarrollo con el certificado local; no usar en producción.
    secure: false,
    // Ajusta el encabezado de origen al destino del backend.
    changeOrigin: true,
  },
};
