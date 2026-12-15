import { NHC2 } from "@openhomekit/nhc2-hobby-api/lib/NHC2";

import { NHC2Logger } from "./nhc2-logger";

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRY_WARNING_DAYS = 30;

// CONNACK return codes for MQTT 3.1.1
const BAD_CREDENTIALS = 4;
const NOT_AUTHORIZED = 5;

// The mqtt client installs an empty error handler and retries every second,
// so without this a rejected token fails silently.
export function logConnectionErrors(client: NHC2["client"], log: NHC2Logger) {
  let lastError: string | undefined;

  client.on("error", (error: Error & { code?: number | string }) => {
    if (error.message === lastError) {
      log.debug(error.message);
      return;
    }
    lastError = error.message;

    if (error.code === BAD_CREDENTIALS || error.code === NOT_AUTHORIZED) {
      log.error(
        "The controller rejected the login (" +
          error.message +
          "). Check the username and password: the Hobby API token may be " +
          "invalid or expired.",
      );
    } else {
      log.error("Connection to the controller failed: " + error.message);
    }
  });

  client.on("connect", () => {
    if (lastError) {
      lastError = undefined;
      log.info("Connected to the controller");
    }
  });
}

// The Hobby API token is a JWT. Returns undefined if no expiry can be read.
function tokenExpiry(token: unknown): Date | undefined {
  if (typeof token !== "string") {
    return undefined;
  }
  try {
    const payload = token.split(".")[1];
    const { exp } = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
    return typeof exp === "number" ? new Date(exp * 1000) : undefined;
  } catch {
    return undefined;
  }
}

// Checks now and then daily, as Homebridge can run for months.
export function watchTokenExpiry(token: unknown, log: NHC2Logger) {
  const expiry = tokenExpiry(token);
  if (!expiry || isNaN(expiry.getTime())) {
    return;
  }
  const date = expiry.toISOString().slice(0, 10);

  const check = () => {
    const remaining = expiry.getTime() - Date.now();
    if (remaining <= 0) {
      log.error(
        "The Hobby API token expired on " + date + ". Create a new one.",
      );
    } else if (remaining <= EXPIRY_WARNING_DAYS * DAY_MS) {
      log.warn(
        "The Hobby API token expires on " + date + ". Create a new one soon.",
      );
    }
  };

  log.info("Hobby API token expiry date: " + date);
  check();
  setInterval(check, DAY_MS).unref();
}
