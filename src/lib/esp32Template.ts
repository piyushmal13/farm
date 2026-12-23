import type { IotDevice } from '../types';

export interface AutomationPreset {
  id: string;
  name: string;
  description: string;
  deviceType: IotDevice['device_type'];
  autoRuleJson: string;
}

export const AUTOMATION_PRESETS: AutomationPreset[] = [
  {
    id: 'summer-heatwave-fogger',
    name: 'Summer Heatwave Fogger',
    description: 'Automatically runs shed misting foggers when temperature reaches 33°C or higher to prevent heat stroke.',
    deviceType: 'fogger',
    autoRuleJson: '{"tempAbove":33}'
  },
  {
    id: 'chick-brooding-heater',
    name: 'Chick Brooding Heater',
    description: 'Turns on brooder heating lamps when shed temperature drops to 29°C or below to protect young chicks.',
    deviceType: 'heater',
    autoRuleJson: '{"tempBelow":29}'
  },
  {
    id: 'low-water-tank-auto-pump',
    name: 'Low Water Tank Auto Pump',
    description: 'Activates the overhead tank pump whenever ultrasonic water level falls to 25% or below.',
    deviceType: 'water_pump',
    autoRuleJson: '{"waterBelow":25}'
  },
  {
    id: 'daily-auto-feeder',
    name: '3x Daily Auto Feeder',
    description: 'Triggers automated feed auger/dispenser three times per day at 07:00, 13:00, and 17:30.',
    deviceType: 'feeder',
    autoRuleJson: '{"schedule":"07:00,13:00,17:30"}'
  }
];

function escapeCppString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

export function generateEsp32Firmware(
  serverBaseUrl: string,
  shedName: string,
  farmPin: string
): string {
  const cleanBaseUrl = serverBaseUrl.trim().replace(/\/+$/, '') || 'http://192.168.1.100:4000';
  const cleanShed = shedName.trim() || 'Shed 1';
  const cleanPin = farmPin.trim();
  const encodedShed = encodeURIComponent(cleanShed);

  const cppBaseUrl = escapeCppString(cleanBaseUrl);
  const cppShedName = escapeCppString(cleanShed);
  const cppShedQuery = escapeCppString(encodedShed);
  const cppFarmPin = escapeCppString(cleanPin);

  return `/*
 * Gavran Farm OS - ESP32 Shed Automation & Telemetry Firmware
 * Target Shed : ${cleanShed}
 * Server Base : ${cleanBaseUrl}
 *
 * Non-blocking millis() architecture (zero delay() calls in loop()):
 *   - Reads DHT22 (GPIO4) + Ultrasonic water tank sensor every 3000 ms
 *   - Polls /api/iot/poll every 10000 ms via WiFi + HTTPClient (with X-Farm-Key)
 *   - Pushes telemetry to /api/iot/ingest every 30000 ms
 *   - Drives 4 Active-LOW/HIGH relay GPIOs:
 *       Fogger GPIO23, Water Pump GPIO22, Feeder GPIO21, Heater GPIO19
 *   - Local offline hysteresis fail-safe when Wi-Fi or server is unreachable:
 *       Fogger ON >= 33.0 C (OFF <= 31.5 C), Heater ON <= 28.0 C (OFF >= 29.5 C)
 *
 * Required Libraries (Arduino IDE Library Manager):
 *   - Built-in ESP32 Core: WiFi.h, WiFiClient.h, WiFiClientSecure.h, HTTPClient.h
 *   - DHT.h (Adafruit "DHT sensor library" + "Adafruit Unified Sensor")
 */

#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>

// -------------------- Wi-Fi & Farm Server Config --------------------
const char* WIFI_SSID       = "YOUR_FARM_WIFI_SSID";
const char* WIFI_PASSWORD   = "YOUR_FARM_WIFI_PASSWORD";
const char* SERVER_BASE_URL = "${cppBaseUrl}";
const char* SHED_NAME       = "${cppShedName}";
const char* SHED_QUERY      = "${cppShedQuery}";
const char* FARM_PIN        = "${cppFarmPin}";

// -------------------- Hardware GPIO Assignments ---------------------
#define DHT_PIN             4
#define DHT_TYPE            DHT22

#define ULTRASONIC_TRIG_PIN 18
#define ULTRASONIC_ECHO_PIN 33  // Use 1k/2k resistor divider if using a 5V HC-SR04

#define RELAY_FOGGER_PIN    23
#define RELAY_WATER_PIN     22
#define RELAY_FEEDER_PIN    21
#define RELAY_HEATER_PIN    19

// Set true for standard Active-LOW optocoupler relay boards (LOW = ON, HIGH = OFF)
// Set false for Active-HIGH relay/SSR/MOSFET boards (HIGH = ON, LOW = OFF)
#define RELAY_ACTIVE_LOW    true

const uint8_t RELAY_ON  = RELAY_ACTIVE_LOW ? LOW  : HIGH;
const uint8_t RELAY_OFF = RELAY_ACTIVE_LOW ? HIGH : LOW;

// -------------------- Ultrasonic Tank Calibration -------------------
// Distance (cm) from top-mounted sensor to water surface
const float TANK_EMPTY_CM = 120.0f;  // 0% water level
const float TANK_FULL_CM  = 15.0f;   // 100% water level

// -------------------- Non-Blocking Timers (ms) ----------------------
const unsigned long SENSOR_INTERVAL_MS         = 3000UL;
const unsigned long POLL_INTERVAL_MS           = 10000UL;
const unsigned long INGEST_INTERVAL_MS         = 30000UL;
const unsigned long WIFI_RECONNECT_INTERVAL_MS = 15000UL;
const unsigned long POLL_STALE_TIMEOUT_MS      = 35000UL;
const uint16_t      HTTP_TIMEOUT_MS            = 5000;

// -------------------- Local Offline Hysteresis Thresholds -----------
const float FOGGER_ON_TEMP_C   = 33.0f;
const float FOGGER_OFF_TEMP_C  = 31.5f;
const float HEATER_ON_TEMP_C   = 28.0f;
const float HEATER_OFF_TEMP_C  = 29.5f;
const float WATER_PUMP_ON_PCT  = 25.0f;
const float WATER_PUMP_OFF_PCT = 85.0f;

// -------------------- Runtime State ---------------------------------
DHT dht(DHT_PIN, DHT_TYPE);

unsigned long lastSensorMs      = 0;
unsigned long lastPollMs        = 0;
unsigned long lastIngestMs      = 0;
unsigned long lastWifiAttemptMs = 0;
unsigned long lastPollSuccessMs = 0;

bool initialPollAttempted   = false;
bool initialIngestAttempted = false;
bool hasEverPolled          = false;
bool offlineMode            = true;

float   lastTempC    = 0.0f;
float   lastHumidity = 0.0f;
float   lastWaterPct = 0.0f;
bool    dhtValid     = false;
bool    waterValid   = false;
uint8_t dhtFailCount = 0;

bool foggerState    = false;
bool waterPumpState = false;
bool feederState    = false;
bool heaterState    = false;

bool writtenFogger    = false;
bool writtenWaterPump = false;
bool writtenFeeder    = false;
bool writtenHeater    = false;

// -------------------- Helper Functions ------------------------------
String jsonEscape(const String& raw) {
  String out;
  out.reserve(raw.length() + 4);
  for (size_t i = 0; i < raw.length(); i++) {
    char c = raw[i];
    if (c == '\\\\' || c == '"') {
      out += '\\\\';
      out += c;
    } else if (c == '\\n') {
      out += "\\\\n";
    } else if (c == '\\r') {
      out += "\\\\r";
    } else if (c == '\\t') {
      out += "\\\\t";
    } else {
      out += c;
    }
  }
  return out;
}

void writeRelayPin(uint8_t pin, bool desiredOn, bool& lastWritten, const char* label, bool force = false) {
  if (force || desiredOn != lastWritten) {
    digitalWrite(pin, desiredOn ? RELAY_ON : RELAY_OFF);
    lastWritten = desiredOn;
    if (!force) {
      Serial.printf("[RELAY] %s -> %s (GPIO %u)\\n", label, desiredOn ? "ON" : "OFF", pin);
    }
  }
}

void applyAllRelays(bool force = false) {
  writeRelayPin(RELAY_FOGGER_PIN, foggerState, writtenFogger, "Fogger", force);
  writeRelayPin(RELAY_WATER_PIN, waterPumpState, writtenWaterPump, "WaterPump", force);
  writeRelayPin(RELAY_FEEDER_PIN, feederState, writtenFeeder, "Feeder", force);
  writeRelayPin(RELAY_HEATER_PIN, heaterState, writtenHeater, "Heater", force);
}

bool readUltrasonicWaterPct(float& outWaterPct) {
  // 10 us hardware trigger pulse for HC-SR04
  digitalWrite(ULTRASONIC_TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(ULTRASONIC_TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(ULTRASONIC_TRIG_PIN, LOW);

  // 30 ms timeout prevents loop stall when sensor is unplugged
  unsigned long durationUs = pulseIn(ULTRASONIC_ECHO_PIN, HIGH, 30000UL);
  if (durationUs == 0) {
    return false;
  }

  float distanceCm = (durationUs * 0.0343f) * 0.5f;
  if (distanceCm < 2.0f || distanceCm > 400.0f) {
    return false;
  }

  float span = TANK_EMPTY_CM - TANK_FULL_CM;
  if (span <= 0.0f) {
    return false;
  }

  float pct = ((TANK_EMPTY_CM - distanceCm) / span) * 100.0f;
  if (pct < 0.0f) pct = 0.0f;
  if (pct > 100.0f) pct = 100.0f;
  outWaterPct = pct;
  return true;
}

void readSensors() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();

  if (isnan(t) || isnan(h)) {
    dhtFailCount++;
    Serial.println(F("[SENSOR] Warning: DHT22 read returned NaN"));
    if (dhtFailCount >= 5) {
      dhtValid = false;
    }
  } else {
    lastTempC = t;
    lastHumidity = h;
    dhtValid = true;
    dhtFailCount = 0;
  }

  float waterPct = 0.0f;
  if (readUltrasonicWaterPct(waterPct)) {
    lastWaterPct = waterPct;
    waterValid = true;
  } else {
    waterValid = false;
  }

  Serial.printf(
    "[SENSOR] Temp: %.1f C (valid=%d) | Humidity: %.1f %% | Water: %.0f %% (valid=%d)\\n",
    lastTempC, dhtValid ? 1 : 0, lastHumidity, lastWaterPct, waterValid ? 1 : 0
  );
}

void applyOfflineHysteresisFailsafe() {
  if (!dhtValid) {
    // Sensor fault while offline: fail safe with thermal relays OFF
    foggerState = false;
    heaterState = false;
  } else {
    // Fogger hysteresis: ON >= 33.0 C, OFF <= 31.5 C
    if (lastTempC >= FOGGER_ON_TEMP_C) {
      foggerState = true;
    } else if (lastTempC <= FOGGER_OFF_TEMP_C) {
      foggerState = false;
    }

    // Heater hysteresis: ON <= 28.0 C, OFF >= 29.5 C
    if (lastTempC <= HEATER_ON_TEMP_C) {
      heaterState = true;
    } else if (lastTempC >= HEATER_OFF_TEMP_C) {
      heaterState = false;
    }

    // Mutual-exclusion interlock: never run fogger and heater at the same time
    if (foggerState && heaterState) {
      heaterState = false;
    }
  }

  // Water pump hysteresis (only when ultrasonic level is valid; protects pump from dry-run)
  if (!waterValid) {
    waterPumpState = false;
  } else if (lastWaterPct <= WATER_PUMP_ON_PCT) {
    waterPumpState = true;
  } else if (lastWaterPct >= WATER_PUMP_OFF_PCT) {
    waterPumpState = false;
  }

  // Never keep feeder continuously ON during offline fail-safe
  feederState = false;

  applyAllRelays();
}

bool beginHttpClient(HTTPClient& http, WiFiClient& plainClient, WiFiClientSecure& secureClient, const String& url) {
  http.setTimeout(HTTP_TIMEOUT_MS);
  if (url.startsWith("https://")) {
    secureClient.setInsecure();
    return http.begin(secureClient, url);
  }
  return http.begin(plainClient, url);
}

bool extractRelayValue(const String& relaysBlock, const char* key, bool fallback) {
  String pattern = "\\"" + String(key) + "\\"";
  int keyIdx = relaysBlock.indexOf(pattern);
  if (keyIdx < 0) return fallback;

  int colonIdx = relaysBlock.indexOf(':', keyIdx + pattern.length());
  if (colonIdx < 0) return fallback;

  int pos = colonIdx + 1;
  while (pos < (int)relaysBlock.length() &&
         (relaysBlock[pos] == ' ' || relaysBlock[pos] == '\\t' ||
          relaysBlock[pos] == '\\r' || relaysBlock[pos] == '\\n')) {
    pos++;
  }
  if (pos >= (int)relaysBlock.length()) return fallback;

  char c = relaysBlock[pos];
  if (c == '1' || c == 't' || c == 'T') return true;
  if (c == '0' || c == 'f' || c == 'F') return false;
  return fallback;
}

bool findRelaysBlock(const String& json, String& outBlock) {
  int searchFrom = 0;
  while (searchFrom < (int)json.length()) {
    int keyIdx = json.indexOf("\\"relays\\"", searchFrom);
    if (keyIdx < 0) return false;

    int pos = keyIdx + 8; // length of "relays"
    while (pos < (int)json.length() &&
           (json[pos] == ' ' || json[pos] == '\\t' || json[pos] == '\\r' || json[pos] == '\\n')) {
      pos++;
    }
    if (pos < (int)json.length() && json[pos] == ':') {
      int braceStart = json.indexOf('{', pos + 1);
      int braceEnd = braceStart >= 0 ? json.indexOf('}', braceStart) : -1;
      if (braceStart >= 0 && braceEnd > braceStart) {
        outBlock = json.substring(braceStart, braceEnd + 1);
        return true;
      }
      return false;
    }
    searchFrom = keyIdx + 8;
  }
  return false;
}

bool pollRelaysFromServer() {
  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;

  String url = String(SERVER_BASE_URL) + "/api/iot/poll?shed=" + String(SHED_QUERY);
  if (!beginHttpClient(http, plainClient, secureClient, url)) {
    Serial.println(F("[POLL] Failed to initialize HTTPClient"));
    return false;
  }

  if (strlen(FARM_PIN) > 0) {
    http.addHeader("X-Farm-Key", FARM_PIN);
  }

  int httpCode = http.GET();
  if (httpCode != HTTP_CODE_OK) {
    Serial.printf("[POLL] HTTP error: %d\\n", httpCode);
    http.end();
    return false;
  }

  String payload = http.getString();
  http.end();

  String relaysBlock;
  if (!findRelaysBlock(payload, relaysBlock)) {
    Serial.println(F("[POLL] Missing or malformed relays object in response"));
    return false;
  }

  foggerState    = extractRelayValue(relaysBlock, "fogger", false);
  waterPumpState = extractRelayValue(relaysBlock, "water_pump", false);
  feederState    = extractRelayValue(relaysBlock, "feeder", false);
  heaterState    = extractRelayValue(relaysBlock, "heater", false);

  applyAllRelays();
  return true;
}

bool ingestTelemetryToServer() {
  if (!dhtValid) return false;

  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  HTTPClient http;

  String url = String(SERVER_BASE_URL) + "/api/iot/ingest";
  if (!beginHttpClient(http, plainClient, secureClient, url)) {
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  if (strlen(FARM_PIN) > 0) {
    http.addHeader("X-Farm-Key", FARM_PIN);
  }

  String body = "{\\"shed\\":\\"" + jsonEscape(String(SHED_NAME)) + "\\"";
  body += ",\\"temp_c\\":" + String(lastTempC, 1);
  body += ",\\"humidity\\":" + String(lastHumidity, 1);
  if (waterValid) {
    body += ",\\"water_level_pct\\":" + String((int)(lastWaterPct + 0.5f));
    body += ",\\"water_ok\\":" + String(lastWaterPct > 15.0f ? 1 : 0);
  }
  body += ",\\"brooder_on\\":" + String(heaterState ? 1 : 0);
  body += "}";

  int httpCode = http.POST(body);
  http.end();

  if (httpCode != HTTP_CODE_OK) {
    Serial.printf("[INGEST] HTTP error: %d\\n", httpCode);
    return false;
  }
  return true;
}

// -------------------- Arduino Entry Points --------------------------
void setup() {
  Serial.begin(115200);

  // Pre-write OFF level before setting OUTPUT to avoid relay chatter at boot
  digitalWrite(RELAY_FOGGER_PIN, RELAY_OFF);
  digitalWrite(RELAY_WATER_PIN, RELAY_OFF);
  digitalWrite(RELAY_FEEDER_PIN, RELAY_OFF);
  digitalWrite(RELAY_HEATER_PIN, RELAY_OFF);

  pinMode(RELAY_FOGGER_PIN, OUTPUT);
  pinMode(RELAY_WATER_PIN, OUTPUT);
  pinMode(RELAY_FEEDER_PIN, OUTPUT);
  pinMode(RELAY_HEATER_PIN, OUTPUT);
  applyAllRelays(true);

  pinMode(ULTRASONIC_TRIG_PIN, OUTPUT);
  digitalWrite(ULTRASONIC_TRIG_PIN, LOW);
  pinMode(ULTRASONIC_ECHO_PIN, INPUT);

  dht.begin();

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiAttemptMs = millis();

  Serial.println(F("\\n=== Gavran Farm OS ESP32 Controller Booted ==="));
  Serial.print(F("Shed   : "));
  Serial.println(SHED_NAME);
  Serial.print(F("Server : "));
  Serial.println(SERVER_BASE_URL);
}

void loop() {
  unsigned long now = millis();

  // 1. Non-blocking Wi-Fi reconnect monitor
  if (WiFi.status() != WL_CONNECTED) {
    if (now - lastWifiAttemptMs >= WIFI_RECONNECT_INTERVAL_MS) {
      lastWifiAttemptMs = now;
      Serial.println(F("[WIFI] Reconnecting..."));
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
  }

  // 2. Read DHT22 + Ultrasonic sensors every 3000 ms
  if (now - lastSensorMs >= SENSOR_INTERVAL_MS) {
    lastSensorMs = now;
    readSensors();

    if (offlineMode) {
      applyOfflineHysteresisFailsafe();
    }
  }

  // 3. Upload sensor readings to /api/iot/ingest every 30000 ms
  if (WiFi.status() == WL_CONNECTED && dhtValid &&
      (!initialIngestAttempted || (now - lastIngestMs >= INGEST_INTERVAL_MS))) {
    initialIngestAttempted = true;
    lastIngestMs = now;
    ingestTelemetryToServer();
  }

  // 4. Poll relay commands from /api/iot/poll every 10000 ms
  if (WiFi.status() == WL_CONNECTED &&
      (!initialPollAttempted || (now - lastPollMs >= POLL_INTERVAL_MS))) {
    initialPollAttempted = true;
    lastPollMs = now;
    if (pollRelaysFromServer()) {
      hasEverPolled = true;
      lastPollSuccessMs = millis();
      if (offlineMode) {
        offlineMode = false;
        Serial.println(F("[ONLINE] Server poll restored - remote relay control active"));
      }
    }
  }

  // 5. Engage local offline hysteresis fail-safe if Wi-Fi drops or server poll is stale
  bool serverHealthy = hasEverPolled &&
                       (WiFi.status() == WL_CONNECTED) &&
                       ((millis() - lastPollSuccessMs) < POLL_STALE_TIMEOUT_MS);

  if (!serverHealthy && !offlineMode) {
    offlineMode = true;
    Serial.println(F("[FAILSAFE] Offline mode active - engaging local hysteresis fail-safe"));
    applyOfflineHysteresisFailsafe();
  }
}
`;
}
