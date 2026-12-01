

// ============================================================================
// 2. FIELD DEFINITIONS AND VALIDATION
//
// Expected request:
// {
//     report_key: "...",
//     readings: [A0 reading, A5 reading]
// }
//
// Database ID and timestamp use the table's automatic defaults.
// ============================================================================
//===========================================================================

const SENSOR_IDS = ["mic_a0", "mic_a5"];

const LEVEL_FIELDS = [
    "initial_baseline_rms_adc",
    "baseline_rms_adc",
    "threshold_rms_adc",
    "rms_adc",
    "min_rms_adc",
    "max_rms_adc"
];

const TIME_FIELDS = [
    "sampled_ms",
    "above_threshold_ms",
    "near_limit_ms"
];

const VALUE_FIELDS = [
    ...LEVEL_FIELDS,
    ...TIME_FIELDS
];

function validatePair(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return "The body must be a JSON object.";
    }

    const keyPattern =
        /^[0-9a-f]{12}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}$/;

    if (
        typeof body.report_key !== "string" ||
        !keyPattern.test(body.report_key)
    ) {
        return "report_key must match the Arduino's 39-character key format.";
    }

    if (!Array.isArray(body.readings) || body.readings.length !== 2) {
        return "Provide exactly two microphone readings.";
    }

    const seen = new Set();

    for (const row of body.readings) {
        if (
            !row ||
            typeof row !== "object" ||
            Array.isArray(row) ||
            !SENSOR_IDS.includes(row.sensor_id) ||
            seen.has(row.sensor_id)
        ) {
            return "Provide one mic_a0 reading and one mic_a5 reading.";
        }

        seen.add(row.sensor_id);

        if (![null, "Start", "Change"].includes(row.baseline_event)) {
            return "baseline_event must be Start, Change, or null.";
        }

        for (const name of LEVEL_FIELDS) {
            // DECIMAL(8,3): five digits before the decimal, three after.
            if (
                typeof row[name] !== "number" ||
                !Number.isFinite(row[name]) ||
                row[name] < 0 ||
                row[name] > 99999.999
            ) {
                return `${row.sensor_id}: invalid ${name}.`;
            }
        }

        for (const name of TIME_FIELDS) {
            if (
                !Number.isInteger(row[name]) ||
                row[name] < 0 ||
                row[name] > 4294967295
            ) {
                return `${row.sensor_id}: invalid ${name}.`;
            }
        }

        if (
            row.sampled_ms === 0 ||
            row.above_threshold_ms > row.sampled_ms ||
            row.near_limit_ms > row.sampled_ms
        ) {
            return `${row.sensor_id}: durations must fit within positive sampled_ms.`;
        }

        // Allow small rounding differences in three-decimal Arduino output.
        if (
            row.min_rms_adc > row.rms_adc + 0.002 ||
            row.rms_adc > row.max_rms_adc + 0.002 ||
            row.min_rms_adc > row.max_rms_adc
        ) {
            return `${row.sensor_id}: RMS must be between the minimum and maximum.`;
        }
    }

    if (body.readings[0].sampled_ms !== body.readings[1].sampled_ms) {
        return "Both readings must describe the same measured interval.";
    }

    return null;
}

// Match the three-decimal precision stored by MySQL.
function normalizeReading(row) {
    const normalized = {
        sensor_id: row.sensor_id,
        baseline_event: row.baseline_event
    };

    for (const field of LEVEL_FIELDS) {
        normalized[field] = row[field].toFixed(3);
    }

    for (const field of TIME_FIELDS) {
        normalized[field] = row[field];
    }

    return normalized;
}

// mysql2 may return DECIMAL values as strings.
// Compare both sides at the same stored precision.
function sameReading(saved, incoming) {
    return (
        saved.sensor_id === incoming.sensor_id &&
        saved.baseline_event === incoming.baseline_event &&
        LEVEL_FIELDS.every(
            field =>
                Number(saved[field]).toFixed(3) === incoming[field]
        ) &&
        TIME_FIELDS.every(
            field => Number(saved[field]) === incoming[field]
        )
    );
}

export {
    SENSOR_IDS,
    VALUE_FIELDS,
    validatePair,
    normalizeReading,
    sameReading
};
