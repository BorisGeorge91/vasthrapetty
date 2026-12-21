export function getCashfreeConfig(requestUrl?: string) {
  const clientId = process.env.CASHFREE_CLIENT_ID;
  const clientSecret = process.env.CASHFREE_CLIENT_SECRET;
  const environment = process.env.CASHFREE_ENVIRONMENT;
  const apiVersion = process.env.CASHFREE_API_VERSION || "2025-01-01";

  if (!clientId || !clientSecret) {
    throw new Error("Cashfree sandbox credentials are not configured.");
  }
  if (environment !== "sandbox") {
    throw new Error("This integration is restricted to Cashfree sandbox mode.");
  }

  const configuredBaseUrl = process.env.APP_BASE_URL;
  const vercelUrl = process.env.VERCEL_URL
    ? "https://" + process.env.VERCEL_URL
    : "";
  const baseUrl = (configuredBaseUrl || vercelUrl || (requestUrl ? new URL(requestUrl).origin : ""))
    .replace(/\/+$/, "");

  if (!baseUrl) {
    throw new Error("The application base URL is not configured.");
  }

  return {
    clientId,
    clientSecret,
    apiVersion,
    apiBaseUrl: "https://sandbox.cashfree.com/pg",
    appBaseUrl: baseUrl,
  };
}

export function cashfreeApiHeaders(config: ReturnType<typeof getCashfreeConfig>) {
  return {
    "x-client-id": config.clientId,
    "x-client-secret": config.clientSecret,
    "x-api-version": config.apiVersion,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}
