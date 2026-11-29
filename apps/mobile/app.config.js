// Igual que app.json, con una excepción: en los builds de EAS el archivo de Firebase llega como variable
// (GOOGLE_SERVICES_JSON). En desarrollo se usa el archivo local google-services.json (no va a git).
const base = require('./app.json');

module.exports = {
  ...base,
  expo: {
    ...base.expo,
    android: {
      ...base.expo.android,
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    },
  },
};
