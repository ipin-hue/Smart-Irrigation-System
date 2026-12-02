
window.APP_CONFIG = {
  SUPABASE_URL: "https://vjphnojbginanefasyun.supabase.co",

  // Gunakan Publishable Key, bukan Secret Key
  SUPABASE_ANON_KEY: "sb_publishable__XgIA141i4y8njwZJ4BH0A_0TWS--lm",

  SENSOR_TABLE: "sensor_readings",
  PREDICTION_TABLE: "irrigation_predictions",
  PUMP_TABLE: "pump_status",

  // FastAPI belum di-hosting online
  API_BASE_URL: "",

  PUMP_ENDPOINT: "/api/pump",
  HISTORY_LIMIT: 8
};
