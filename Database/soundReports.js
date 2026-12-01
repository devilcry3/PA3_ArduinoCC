import {
    VALUE_FIELDS,
    sameReading
} from "../validation/sensorValidation.js";

// ============================================================================
// 3. DATABASE HELPERS
//
// Values use SQL placeholders.
// One borrowed connection handles the entire transaction.
// ============================================================================
// Retrieve the previous saved baseline for changed sensors.

const COLUMNS = [
    "report_key",
    "sensor_id",
    "baseline_event",
    ...VALUE_FIELDS
];

async function getPreviousBaselines(connection, readings) {

    const previousBaselines = {};

    for (const row of readings) {

        // Only query sensors reporting a baseline change.
        if (row.baseline_event !== "Change") {
            continue;
        }

        const [results] = await connection.execute(
            `SELECT baseline_rms_adc
             FROM pa3_Ard_DualSound
             WHERE sensor_id = ?
             ORDER BY id DESC
             LIMIT 1`,
            [row.sensor_id]
        );

        previousBaselines[row.sensor_id] =
            results[0]?.baseline_rms_adc ?? null;
    }

    return previousBaselines;
}

async function insertPair(connection, reportKey, readings) {
    const rowPlaceholders =
        `(${COLUMNS.map(() => "?").join(", ")})`;

    const sql = `
        INSERT INTO pa3_Ard_DualSound
        (${COLUMNS.join(", ")})
        VALUES ${rowPlaceholders}, ${rowPlaceholders}
    `;

    const values = readings.flatMap(row => [
        reportKey,
        row.sensor_id,
        row.baseline_event,
        ...VALUE_FIELDS.map(field => row[field])
    ]);

    await connection.execute(sql, values);
}

async function isIdenticalSavedPair(connection, reportKey, readings) {
    const [savedRows] = await connection.execute(
        `SELECT ${COLUMNS.join(", ")}
         FROM pa3_Ard_DualSound
         WHERE report_key = ?`,
        [reportKey]
    );

    // A duplicate-key error alone does not prove BOTH readings were saved.
    return (
        savedRows.length === 2 &&
        readings.every(incoming => {
            const saved = savedRows.find(
                row => row.sensor_id === incoming.sensor_id
            );

            return saved && sameReading(saved, incoming);
        })
    );
}

export {
    getPreviousBaselines,
    insertPair,
    isIdenticalSavedPair
};