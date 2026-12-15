/*
  Dual MAX4466 activity monitor: Arduino UNO WiFi Rev2 (megaAVR).
  Both VCC -> 3.3V; both GND -> GND; OUT -> A0 and A5.
  Serial Monitor 115200 baud. Requires WiFiNINA. Values are NOT dBA.

  Merged version: readable paired reports plus the original WiFiNINA HTTP POST.
  Default reports cover 20 seconds of measured time. Either mic exceeding
  its threshold for 5 continuous seconds closes BOTH summaries early.
  A below-threshold 100 ms window resets that mic's continuous counter.
  Every report resets both counters: earliest next report is 5 seconds later.

  Each mic independently qualifies for upward adaptation after TWO consecutive
  reports ending with 5 continuous elevated seconds, with no near-limit windows
  in either qualifying report. Move 25% toward the median of its last ten
  one-second RMS levels. Downward adaptation requires 30 continuous measured
  seconds below 70% of its baseline; move 10% toward recent median at report end.
  Threshold = max(baseline * 1.70, baseline + 1 ADC count).
  Threshold/baseline never change inside a reporting period.

  Start marks first accepted report per mic; Change marks first report using
  a newer baseline; otherwise null. Initial baseline never changes.
  Reports are immutable while pending. Baseline adaptation occurs when the
  report closes, independent of transport success. See acceptPendingPair().
  Failed sends pause sampling until accepted (no unbounded RAM queue).
  This preserves records but creates explicitly unmeasured gaps. A future
  server should accept both rows atomically and deduplicate retries.

  Near-limit duration counts entire 100 ms windows with ANY near-limit sample,
  not exact clipping time. Supply limit 664 comes from the user's 3.3V test
  against the board's VDD ADC reference. Revise if supply/reference changes.
  Multiplexed samples are not simultaneous or full-bandwidth audio capture.
  Loose header contacts can still cause false signals; startup bias checks
  catch gross faults but cannot prove that physical connections are reliable.

  Test: quiet startup; 20 s ordinary activity -> normal report. Sustained
  louder sound -> early report after 5 s; repeat -> adaptation notice; NEXT
  report shows Change. Pause sound >=30 s -> gradual downward changes.
*/
#include <Arduino.h>
#include <WiFiNINA.h>
#include <math.h>
#include <string.h>
#include <stdio.h>

// ============================================================================
// 1. WI-FI AND SERVER: retained from your working HTTP example.
// Change pass to your real Wi-Fi password before uploading.
// Arduino sends to EC2; your future Node.js route handles the database.
// ============================================================================

//----------------------MY WIFI---------------------

char ssid[] = "Th3 L0ST B1zaar";
char pass[] = "P0w3rth!rstS200O"; //left my wifi info in here

//char ssid[] = "Verizon-SM-G930V-1D8F";
//char pass[] = "Fyyn915)"; //left my wifi info in here

//------------------------FOR JACK WIFI----------------------------

//char ssid[] = "GIMM-Lab";
//char pass[] = "34cP0WwMjdKB71"; 

char server[] = "129.146.142.115";
const int port = 3000;
const uint32_t RESPONSE_TIMEOUT_MS = 8000UL;
const uint32_t RETRY_MS = 5000UL;
const uint32_t LONG_GAP_MS = 1000UL; // Reset recent adaptation evidence after a long gap.
WiFiClient client;

// 2. SENSOR SETTINGS: pins, timing, and adaptation amounts.
const uint8_t MIC_COUNT = 2;
const uint8_t MIC_PINS[MIC_COUNT] = {A0, A5};
const char *const MIC_IDS[MIC_COUNT] = {"mic_a0", "mic_a5"};
const uint32_t WINDOW_US = 100000UL;
const uint32_t NORMAL_US = 20000000UL;
const uint32_t EARLY_US = 5000000UL;
const uint32_t LOWER_US = 30000000UL;
const uint8_t STARTUP_WINDOWS = 100;
const uint8_t HISTORY_SIZE = 10;
const float THRESHOLD_MULTIPLIER = 1.70f;
const float MIN_THRESHOLD_MARGIN = 1.0f;
const float UP_RATE = 0.25f;
const float DOWN_RATE = 0.20f;
const int MIC_SUPPLY_ADC = 664;
const int RAIL_MARGIN_ADC = 4;
// Broad diagnostic bounds around half the measured microphone supply.
const float MIN_MEAN_ADC = MIC_SUPPLY_ADC * 0.35f;
const float MAX_MEAN_ADC = MIC_SUPPLY_ADC * 0.65f;

// 3. DATA: short windows, running summaries, and completed reports.
struct WindowReading {
  float mean, rms;
  uint32_t samples, durationUs;
  bool nearLimit;
};
struct Summary {
  float energy, meanSum, minimum, maximum;
  uint32_t samples, sampledUs, aboveUs, limitUs;
};
struct MicState {
  float initial, baseline, threshold;
  float history[HISTORY_SIZE];
  uint8_t historyNext, historyCount, secondWindows;
  float secondEnergy;
  uint32_t secondSamples;
  bool secondInvalid;
  uint32_t continuousAboveUs, continuousBelowUs;
  uint8_t elevatedReports;
  uint32_t baselineVersion, acceptedVersion;
  bool everAccepted;
  Summary report;
};
enum BaselineEvent { EVENT_NONE, EVENT_START, EVENT_CHANGE };
struct ReportRow {
  Summary summary;
  float initial, baseline, threshold;
  uint32_t baselineVersion;
  BaselineEvent event;
};
struct ReportPair {
  ReportRow row[MIC_COUNT];
  uint32_t number, uptimeMs;
  char reportKey[40]; // Shared by both rows; unchanged during retries.
  bool early, trigger[MIC_COUNT];
};
MicState mics[MIC_COUNT] = {};
ReportPair pending = {};
bool hasPending = false;
uint32_t reportNumber = 0, nextRetryMs = 0;
uint8_t firstReportProgress = 0;
char sessionPrefix[31]; // MAC + startup time + startup noise/timing token.
uint32_t deliveryStartedMs = 0;
bool deliveryFailed = false;

// Explicit declarations keep Arduino's automatic prototypes from placing
// custom types before their definitions. Default argument is declared here.
float thresholdFor(float base);
float summaryRms(const Summary &s);
void resetSummary(Summary &s);
float medianOf(const float *values, uint8_t count);
void readPair(WindowReading (&out)[MIC_COUNT]);
uint32_t cappedAdd(uint32_t a, uint32_t b, uint32_t cap);
void addWindow(MicState &m, const WindowReading &w);
void adaptBaseline(uint8_t i);
const char *eventName(BaselineEvent e);
void cell(float value, uint8_t decimals = 2);
void line(const __FlashStringHelper *label, float a, float b);
void printReadable(const ReportPair &p);
void closeReport(bool early);
void connectToWiFi();
String buildJson(const ReportPair &pair);
void createSessionPrefix();
bool readResponseLine(String &lineText, uint32_t started);
bool sendToServer(const String &jsonData, const char *reportKey);
void resetRecentEvidence();
bool acceptPendingPair(const ReportPair &pair);
void servicePending();

// 4. MEASUREMENT AND BASELINE CALCULATIONS: original sensor logic.
float thresholdFor(float base) {
  float a = base * THRESHOLD_MULTIPLIER;
  float b = base + MIN_THRESHOLD_MARGIN;
  return a > b ? a : b;
}
float summaryRms(const Summary &s) {
  return s.samples ? sqrtf(s.energy / s.samples) : 0;
}
void resetSummary(Summary &s) {
  s = Summary{};
  s.minimum = 1024;
}
float medianOf(const float *values, uint8_t count) {
  float sorted[STARTUP_WINDOWS];
  for (uint8_t i = 0; i < count; ++i) sorted[i] = values[i];
  for (uint8_t i = 1; i < count; ++i) {
    float v = sorted[i];
    int j = i - 1;
    while (j >= 0 && sorted[j] > v) {
      sorted[j + 1] = sorted[j];
      --j;
    }
    sorted[j + 1] = v;
  }
  return count % 2 ? sorted[count / 2]
    : (sorted[count / 2 - 1] + sorted[count / 2]) * 0.5f;
}
void readPair(WindowReading (&out)[MIC_COUNT]) {
  float mean[MIC_COUNT] = {}, m2[MIC_COUNT] = {};
  uint32_t count[MIC_COUNT] = {};
  bool limit[MIC_COUNT] = {};
  uint32_t started = micros();
  do {
    for (uint8_t i = 0; i < MIC_COUNT; ++i) {
      analogRead(MIC_PINS[i]); // Discard conversion after input switch.
      int raw = analogRead(MIC_PINS[i]);
      ++count[i];
      float delta = raw - mean[i];
      mean[i] += delta / count[i];
      m2[i] += delta * (raw - mean[i]);
      if (raw <= RAIL_MARGIN_ADC || raw >= MIC_SUPPLY_ADC - RAIL_MARGIN_ADC)
        limit[i] = true;
    }
  } while ((uint32_t)(micros() - started) < WINDOW_US);
  uint32_t elapsed = micros() - started;
  for (uint8_t i = 0; i < MIC_COUNT; ++i) {
    float variance = m2[i] / count[i];
    out[i] = {mean[i], sqrtf(variance > 0 ? variance : 0),
              count[i], elapsed, limit[i]};
  }
}
uint32_t cappedAdd(uint32_t a, uint32_t b, uint32_t cap) {
  return a >= cap || b >= cap - a ? cap : a + b;
}
void addWindow(MicState &m, const WindowReading &w) {
  Summary &s = m.report;
  float energy = w.rms * w.rms * w.samples;
  s.energy += energy;
  s.meanSum += w.mean * w.samples;
  s.samples += w.samples;
  s.sampledUs += w.durationUs;
  if (w.rms < s.minimum) s.minimum = w.rms;
  if (w.rms > s.maximum) s.maximum = w.rms;
  bool above = w.rms > m.threshold;
  if (above) s.aboveUs += w.durationUs;
  if (w.nearLimit) s.limitUs += w.durationUs;
  m.continuousAboveUs = above
    ? cappedAdd(m.continuousAboveUs, w.durationUs, EARLY_US) : 0;
  bool valid = !w.nearLimit && w.mean >= MIN_MEAN_ADC && w.mean <= MAX_MEAN_ADC;
  m.continuousBelowUs = valid && w.rms < m.baseline * 0.70f
    ? cappedAdd(m.continuousBelowUs, w.durationUs, LOWER_US) : 0;
  m.secondEnergy += energy;
  m.secondSamples += w.samples;
  m.secondInvalid = m.secondInvalid || !valid;
  if (++m.secondWindows == 10) {
    m.history[m.historyNext] = m.secondInvalid ? NAN
      : sqrtf(m.secondEnergy / m.secondSamples);
    m.historyNext = (m.historyNext + 1) % HISTORY_SIZE;
    if (m.historyCount < HISTORY_SIZE) ++m.historyCount;
    m.secondWindows = 0;
    m.secondEnergy = 0;
    m.secondSamples = 0;
    m.secondInvalid = false;
  }
}
// Called only AFTER snapshotting the completed report.
void adaptBaseline(uint8_t i) {
  MicState &m = mics[i];
  bool qualifies = m.continuousAboveUs >= EARLY_US && m.report.limitUs == 0;
  m.elevatedReports = qualifies ? (m.elevatedReports < 2 ? m.elevatedReports + 1 : 2) : 0;
  if (m.historyCount < HISTORY_SIZE) return;
  for (uint8_t j = 0; j < HISTORY_SIZE; ++j)
    if (!isfinite(m.history[j])) { m.elevatedReports = 0; return; }
  float target = medianOf(m.history, HISTORY_SIZE);
  float updated = m.baseline;
  if (m.elevatedReports >= 2 && target > m.baseline) {
    updated += UP_RATE * (target - m.baseline);
  } else if (m.continuousBelowUs >= LOWER_US && target < m.baseline) {
    updated += DOWN_RATE * (target - m.baseline);
  }
  if (fabsf(updated - m.baseline) < 0.001f) return;
  Serial.print(F("# NEXT PERIOD: ")); Serial.print(MIC_IDS[i]);
  Serial.print(F(" baseline ")); Serial.print(m.baseline, 2);
  Serial.print(F(" -> ")); Serial.print(updated, 2);
  Serial.println(F("; its next report will say Change."));
  m.baseline = updated;
  m.threshold = thresholdFor(updated);
  ++m.baselineVersion;
  m.elevatedReports = 0;
  m.continuousBelowUs = 0;
}
// 5. READABLE SERIAL OUTPUT: original paired display.
const char *eventName(BaselineEvent e) {
  return e == EVENT_START ? "Start" : e == EVENT_CHANGE ? "Change" : "-";
}
// Fixed-width numeric columns without AVR printf floating-point support.
void cell(float value, uint8_t decimals) {
  uint8_t digits = 1;
  float n = fabsf(value) + (decimals == 0 ? 0.5f : 0.005f);
  while (n >= 10) { ++digits; n /= 10; }
  uint8_t used = digits + (value < 0 ? 1 : 0) + (decimals ? decimals + 1 : 0);
  for (uint8_t k = used; k < 12; ++k) Serial.print(' ');
  Serial.print(value, decimals);
}
void line(const __FlashStringHelper *label, float a, float b) {
  Serial.print(label); cell(a); cell(b); Serial.println();
}
void printReadable(const ReportPair &p) {
  const ReportRow &a = p.row[0], &b = p.row[1];
  const Summary &x = a.summary, &y = b.summary;
  Serial.println();
  Serial.print(F("REPORT ")); Serial.print(p.number);
  Serial.print(F(" | uptime ")); Serial.print(p.uptimeMs / 1000UL);
  Serial.print(F(" s | "));
  if (!p.early) Serial.println(F("NORMAL: 20 seconds measured"));
  else {
    Serial.print(F("EARLY: 5 continuous seconds above threshold on "));
    if (p.trigger[0]) Serial.print(F("A0 "));
    if (p.trigger[1]) Serial.print(F("A5"));
    Serial.println();
  }
  Serial.println(F("Sound levels: RMS ADC counts, NOT decibels."));
  Serial.println(F("Measurement                           A0          A5"));
  Serial.print(F("Baseline event              "));
  const char *ea = eventName(a.event), *eb = eventName(b.event);
  for (uint8_t i = strlen(ea); i < 12; ++i) Serial.print(' ');
  Serial.print(ea);
  for (uint8_t i = strlen(eb); i < 12; ++i) Serial.print(' ');
  Serial.println(eb);
  line(F("Overall sound RMS           "), summaryRms(x), summaryRms(y));
  line(F("Lowest 100 ms RMS           "), x.minimum, y.minimum);
  line(F("Highest 100 ms RMS          "), x.maximum, y.maximum);
  line(F("Initial baseline            "), a.initial, b.initial);
  line(F("Current baseline            "), a.baseline, b.baseline);
  line(F("Threshold used              "), a.threshold, b.threshold);
  line(F("Measured seconds            "), x.sampledUs / 1000000.0f, y.sampledUs / 1000000.0f);
  line(F("Above threshold: seconds    "), x.aboveUs / 1000000.0f, y.aboveUs / 1000000.0f);
  line(F("Above threshold: percent    "), 100.0f * x.aboveUs / x.sampledUs, 100.0f * y.aboveUs / y.sampledUs);
  line(F("Near-limit windows: seconds "), x.limitUs / 1000000.0f, y.limitUs / 1000000.0f);
  float meanA = x.meanSum / x.samples, meanB = y.meanSum / y.samples;
  line(F("Electrical center           "), meanA, meanB);
  if (meanA < MIN_MEAN_ADC || meanA > MAX_MEAN_ADC ||
      meanB < MIN_MEAN_ADC || meanB > MAX_MEAN_ADC)
    Serial.println(F("# CHECK CONNECTIONS: electrical center outside expected range."));
}
// 6. REPORT COMPLETION: snapshot both microphones before changing baselines.
void closeReport(bool early) {
  pending = ReportPair{};
  pending.number = ++reportNumber;
  pending.uptimeMs = millis();
  deliveryStartedMs = pending.uptimeMs;
  deliveryFailed = false;
  snprintf(pending.reportKey, sizeof(pending.reportKey), "%s-%08lx",
           sessionPrefix, (unsigned long)pending.number);
  pending.early = early;
  for (uint8_t i = 0; i < MIC_COUNT; ++i) {
    MicState &m = mics[i];
    pending.trigger[i] = m.continuousAboveUs >= EARLY_US;
    ReportRow &r = pending.row[i];
    r.summary = m.report;
    r.initial = m.initial; r.baseline = m.baseline; r.threshold = m.threshold;
    r.baselineVersion = m.baselineVersion;
    r.event = !m.everAccepted ? EVENT_START
      : m.baselineVersion != m.acceptedVersion ? EVENT_CHANGE : EVENT_NONE;
  }
  printReadable(pending);
  Serial.print(F("# REPORT KEY: ")); Serial.println(pending.reportKey);
  Serial.println(F("# SAMPLING PAUSED: sending both rows; retaining them until acknowledged."));
  digitalWrite(LED_BUILTIN, LOW);
  for (uint8_t i = 0; i < MIC_COUNT; ++i) {
    adaptBaseline(i);
    resetSummary(mics[i].report);
    mics[i].continuousAboveUs = 0;
  }
  hasPending = true;
  nextRetryMs = millis();
}
// ============================================================================
// 7. NETWORK FUNCTIONS
// connectToWiFi: your original retry loop and IP display.
// buildJson: replaces the example temperature/humidity body with both mics.
// sendToServer: your original client.connect + HTTP headers/body approach.
// acceptPendingPair: joins these functions to the existing report lifecycle.
// ============================================================================
void connectToWiFi() {
  Serial.println(F("Connecting to Wi-Fi..."));
  while (WiFi.status() != WL_CONNECTED) {
    Serial.println(F("Trying Wi-Fi connection..."));
    WiFi.begin(ssid, pass);
    delay(5000);
  }
  Serial.println(F("Connected!"));
  Serial.print(F("IP Address: "));
  Serial.println(WiFi.localIP());
}

// Generated once at startup, not again on reconnect. This is a best-effort
// session identifier, not a cryptographic UUID. The server must reject a key
// reused with different values rather than overwrite or acknowledge it.
void createSessionPrefix() {
  byte mac[6];
  WiFi.macAddress(mac);
  unsigned long bootTime = WiFi.getTime(); // May be zero if time is unavailable.
  uint32_t token = micros();
  for (uint8_t i = 0; i < 64; ++i)
    token = (token ^ (uint32_t)analogRead(MIC_PINS[i % MIC_COUNT]) ^ micros()) * 16777619UL;
  snprintf(sessionPrefix, sizeof(sessionPrefix),
    "%02x%02x%02x%02x%02x%02x-%08lx-%08lx",
    (unsigned int)mac[0], (unsigned int)mac[1], (unsigned int)mac[2],
    (unsigned int)mac[3], (unsigned int)mac[4], (unsigned int)mac[5],
    bootTime, (unsigned long)token);
}

// Bounded HTTP header reader. Echoes received bytes to Serial Monitor.
// A single deadline covers all headers, including a missing/truncated reply.
bool readResponseLine(String &lineText, uint32_t started) {
  lineText = "";
  while ((uint32_t)(millis() - started) < RESPONSE_TIMEOUT_MS) {
    if (client.available()) {
      char c = client.read();
      Serial.write(c);
      if (c == '\n') return true;
      if (c != '\r') {
        if (lineText.length() >= 160) return false;
        lineText += c;
      }
    } else if (!client.connected()) return false;
    else delay(1);
  }
  return false;
}

// One request contains two readings. Keep numbers numeric and missing events
// JSON null. mean_adc remains a Serial diagnostic, not a database field.
String buildJson(const ReportPair &pair) {
  String jsonData;
  jsonData.reserve(1000);
  jsonData = "{\"report_key\":\"";
  jsonData += pair.reportKey;
  jsonData += "\",\"readings\":[";
  for (uint8_t i = 0; i < MIC_COUNT; ++i) {
    const ReportRow &r = pair.row[i];
    const Summary &s = r.summary;
    if (i > 0) jsonData += ',';
    jsonData += "{\"sensor_id\":\"";
    jsonData += MIC_IDS[i];
    jsonData += "\",\"baseline_event\":";
    if (r.event == EVENT_NONE) jsonData += "null";
    else {
      jsonData += '"';
      jsonData += eventName(r.event);
      jsonData += '"';
    }
    jsonData += ",\"initial_baseline_rms_adc\":"; jsonData += String(r.initial, 3);
    jsonData += ",\"baseline_rms_adc\":"; jsonData += String(r.baseline, 3);
    jsonData += ",\"threshold_rms_adc\":"; jsonData += String(r.threshold, 3);
    jsonData += ",\"rms_adc\":"; jsonData += String(summaryRms(s), 3);
    jsonData += ",\"min_rms_adc\":"; jsonData += String(s.minimum, 3);
    jsonData += ",\"max_rms_adc\":"; jsonData += String(s.maximum, 3);
    jsonData += ",\"sampled_ms\":"; jsonData += String(s.sampledUs / 1000UL);
    jsonData += ",\"above_threshold_ms\":"; jsonData += String(s.aboveUs / 1000UL);
    jsonData += ",\"near_limit_ms\":"; jsonData += String(s.limitUs / 1000UL);
    jsonData += '}';
  }
  jsonData += "]}";
  return jsonData;
}

bool sendToServer(const String &jsonData, const char *reportKey) {
  client.stop();
  Serial.println(F("Connecting to server..."));
  if (!client.connect(server, port)) {
    Serial.println(F("Connection failed."));
    return false;
  }
  Serial.println(F("Connected to server."));

  // Same destination, route, and HTTP request structure as your original.
  client.println("POST /api/sensor HTTP/1.1");
  client.print("Host: "); client.print(server); client.print(':'); client.println(port);
  client.println("Content-Type: application/json");
  client.print("Content-Length: "); client.println(jsonData.length());
  client.println("Connection: close");
  client.println();
  size_t written = client.print(jsonData); // Exactly Content-Length bytes.
  if (written != jsonData.length()) {
    client.stop();
    Serial.println(F("# Incomplete request write; retaining report for retry."));
    return false;
  }

  // A generic 200 from the old temperature route is NOT enough. The new
  // Node.js route must commit/verify BOTH rows, then echo X-Report-Key.
  Serial.println(F("# SERVER RESPONSE HEADERS:"));
  uint32_t started = millis();
  String responseLine;
  bool statusOK = false, keyOK = false, headersComplete = false;
  if (readResponseLine(responseLine, started) && responseLine.startsWith("HTTP/")) {
    int space = responseLine.indexOf(' ');
    String status = responseLine.substring(space + 1, space + 4);
    statusOK = space >= 0 && (status == "200" || status == "201");
    for (uint8_t h = 0; h < 32; ++h) {
      if (!readResponseLine(responseLine, started)) break;
      if (responseLine.length() == 0) { headersComplete = true; break; }
      int colon = responseLine.indexOf(':');
      if (colon < 0) continue;
      String name = responseLine.substring(0, colon);
      name.toLowerCase();
      if (name == "x-report-key") {
        String value = responseLine.substring(colon + 1);
        value.trim();
        keyOK = value == reportKey;
      }
    }
  }
  client.stop(); // Response body isn't needed; acknowledgment is in headers.
  bool accepted = statusOK && keyOK && headersComplete;
  Serial.println(accepted ? F("# PAIR ACKNOWLEDGED: both rows accepted by server.")
                          : F("# PAIR NOT ACKNOWLEDGED: retaining the same key and readings."));
  return accepted;
}

bool acceptPendingPair(const ReportPair &pair) {
  if (WiFi.status() != WL_CONNECTED) connectToWiFi();
  String jsonData = buildJson(pair);
  return sendToServer(jsonData, pair.reportKey);
}

// 8. DELIVERY STATE: original pending report / marker behavior.
// Sampling pauses during networking; those gaps are not measured sound time.
// Retry protection requires the SQL unique key AND the Node.js transaction.
// Pending data is in RAM: a power loss/reset loses an unacknowledged report.
void resetRecentEvidence() {
  for (uint8_t i = 0; i < MIC_COUNT; ++i) {
    mics[i].continuousAboveUs = 0;
    mics[i].continuousBelowUs = 0;
    mics[i].elevatedReports = 0;
    mics[i].historyCount = 0;
    mics[i].historyNext = 0;
    mics[i].secondWindows = 0;
    mics[i].secondEnergy = 0;
    mics[i].secondSamples = 0;
    mics[i].secondInvalid = false;
  }
}

void servicePending() {
  if ((int32_t)(millis() - nextRetryMs) < 0) return;
  if (acceptPendingPair(pending)) {
    for (uint8_t i = 0; i < MIC_COUNT; ++i) {
      mics[i].everAccepted = true;
      mics[i].acceptedVersion = pending.row[i].baselineVersion;
    }
    uint32_t gapMs = millis() - deliveryStartedMs;
    // Brief successful sends retain recent measured-time adaptation history.
    // Failed/long sends invalidate continuity; retain the baselines themselves.
    if (deliveryFailed || gapMs >= LONG_GAP_MS) {
      resetRecentEvidence();
      Serial.println(F("# Recent adaptation history reset after delivery gap; baselines retained."));
    }
    Serial.print(F("# UNMEASURED GAP: ")); Serial.print(gapMs / 1000.0f, 3);
    Serial.println(F(" seconds; excluded from measured time. Sampling resumes."));
    hasPending = false;
  } else {
    deliveryFailed = true;
    resetRecentEvidence();
    Serial.print(F("# RETRY IN 5 SECONDS: ")); Serial.println(pending.reportKey);
    Serial.println(F("# Sampling remains paused; report and Start/Change markers retained."));
    nextRetryMs = millis() + RETRY_MS;
    digitalWrite(LED_BUILTIN, LOW);
  }
}
// 9. ARDUINO ENTRY POINTS: setup connects and calibrates; loop samples/reports.
void setup() {
  Serial.begin(115200);
  delay(250); // Brief serial startup grace; never wait indefinitely for a PC.
  Serial.println(F("\n# BOOT: Dual microphone monitor has started."));
  Serial.println(F("# NETWORK MODE: paired reports sent to EC2 /api/sensor."));
  connectToWiFi(); // Connect before collecting the initial sound baseline.
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
  for (uint8_t i = 0; i < MIC_COUNT; ++i) pinMode(MIC_PINS[i], INPUT);
  analogReference(VDD);
  createSessionPrefix();
  Serial.println(F("# INPUTS READY: A0 and A5; both modules powered from 3.3V."));
  Serial.println(F("# Next: 10-second baseline, then up to 20 seconds for the first report."));
  bool valid = false;
  while (!valid) {
    float levels[MIC_COUNT][STARTUP_WINDOWS];
    bool channelValid[MIC_COUNT] = {true, true};
    Serial.println(F("# Collecting 10-second baseline. Keep normal background conditions."));
    for (uint8_t w = 0; w < STARTUP_WINDOWS; ++w) {
      WindowReading pair[MIC_COUNT];
      readPair(pair);
      for (uint8_t i = 0; i < MIC_COUNT; ++i) {
        levels[i][w] = pair[i].rms;
        if (pair[i].nearLimit || pair[i].mean < MIN_MEAN_ADC || pair[i].mean > MAX_MEAN_ADC)
          channelValid[i] = false;
      }
      if ((w + 1) % 10 == 0) {
        Serial.print(F("# BASELINE: ")); Serial.print((w + 1) / 10);
        Serial.print(F("/10 seconds measured | A0 "));
        Serial.print(channelValid[0] ? F("OK so far") : F("CHECK INPUT"));
        Serial.print(F(" | A5 "));
        Serial.println(channelValid[1] ? F("OK so far") : F("CHECK INPUT"));
      }
    }
    valid = channelValid[0] && channelValid[1];
    if (!valid) {
      for (uint8_t i = 0; i < MIC_COUNT; ++i) if (!channelValid[i]) {
        Serial.print(F("# Baseline rejected on ")); Serial.print(MIC_IDS[i]);
        Serial.println(F(": near limit or abnormal electrical center. Check contact/gain/sound."));
      }
      Serial.println(F("# RETRYING baseline in 1 second; this is not a stalled program."));
      delay(1000);
      continue;
    }
    for (uint8_t i = 0; i < MIC_COUNT; ++i) {
      mics[i].initial = medianOf(levels[i], STARTUP_WINDOWS);
      mics[i].baseline = mics[i].initial;
      mics[i].threshold = thresholdFor(mics[i].baseline);
      resetSummary(mics[i].report);
    }
  }
  Serial.println(F("# BASELINE COMPLETE. Calibration accepted for both microphones."));
  Serial.println(F("Measurement                           A0          A5"));
  line(F("Starting baseline           "), mics[0].baseline, mics[1].baseline);
  line(F("Starting threshold          "), mics[0].threshold, mics[1].threshold);
  Serial.println(F("# MONITORING: normal reports 20 s; sustained-high trigger 5 s."));
  Serial.println(F("# Start/Change describe the baseline USED by that report. '-' means null."));
}
void loop() {
  if (hasPending) { servicePending(); return; }
  WindowReading pair[MIC_COUNT];
  readPair(pair);
  bool anyAbove = false, early = false;
  for (uint8_t i = 0; i < MIC_COUNT; ++i) {
    addWindow(mics[i], pair[i]);
    anyAbove = anyAbove || pair[i].rms > mics[i].threshold;
    early = early || mics[i].continuousAboveUs >= EARLY_US;
  }
  digitalWrite(LED_BUILTIN, anyAbove ? HIGH : LOW);
  if (early || mics[0].report.sampledUs >= NORMAL_US) closeReport(early);
  else if (reportNumber == 0) {
    uint8_t seconds = mics[0].report.sampledUs / 1000000UL;
    if (seconds >= firstReportProgress + 5) {
      firstReportProgress = seconds;
      Serial.print(F("# FIRST REPORT: collecting ")); Serial.print((int)seconds);
      Serial.println(F("/20 seconds. Program is sampling normally."));
    }
  }
}
