const REQUIRED_ENV = ["STARLINE_APP_ID", "STARLINE_APP_SECRET"];

/**
 * Read only the presence of StarLine credentials.
 * Never return credential values to the client or write them to logs.
 */
export function getStarLineStatus(env = process.env) {
  const missing = REQUIRED_ENV.filter((name) => !String(env[name] || "").trim());
  const credentialsConfigured = missing.length === 0;

  return {
    provider: "StarLine",
    integration: credentialsConfigured
      ? "credentials_present_adapter_pending"
      : "awaiting_approval",
    credentialsConfigured,
    missingSettings: missing,
    capabilities: {
      vehicleState: "not_connected",
      telemetry: "not_connected",
      commands: "disabled",
      eventLog: "not_connected"
    },
    message: credentialsConfigured
      ? "Credentials are present. API authorization and endpoint mapping still need to be implemented against the approved StarLine documentation."
      : "Waiting for StarLine Open API approval. Add credentials to the server environment only after they are issued."
  };
}

/**
 * Deliberately fail closed until the approved API specification is available.
 * This prevents the app from pretending that vehicle data or commands work.
 */
export function requireStarLineAdapter() {
  const error = new Error(
    "StarLine API adapter is not configured. Waiting for approved API documentation."
  );
  error.code = "STARLINE_ADAPTER_PENDING";
  error.statusCode = 503;
  throw error;
}
