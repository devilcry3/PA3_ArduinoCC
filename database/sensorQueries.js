export async function getSessionSummaries(connection) {

    const sql = `
        SELECT
            LEFT(report_key, 30) AS session_id,
            sensor_id,
            MIN(recorded_at) AS session_start,
            AVG(baseline_rms_adc) AS average_baseline,
            COUNT(*) AS total_readings,
            COUNT(
                CASE WHEN baseline_event = 'Change' THEN 1 END
            ) AS baseline_changes
        FROM pa3_Ard_DualSound
        GROUP BY session_id, sensor_id
        ORDER BY session_start DESC, sensor_id ASC;
    `;

    const [rows] = await connection.execute(sql);

    return rows;
}

export async function getSessionOptions(connection) {

    const sql = `
        SELECT
            LEFT(report_key, 30) AS session_id,
            MIN(recorded_at) AS session_start,
            MAX(recorded_at) AS session_end,
            COUNT(DISTINCT report_key) AS total_reports,
            COUNT(*) AS total_readings,
            MIN(
                CAST(CONV(RIGHT(report_key, 8), 16, 10) AS UNSIGNED)
            ) AS first_report,
            MAX(
                CAST(CONV(RIGHT(report_key, 8), 16, 10) AS UNSIGNED)
            ) AS last_report
        FROM pa3_Ard_DualSound
        GROUP BY session_id
        ORDER BY session_start DESC;
    `;

    const [rows] = await connection.execute(sql);

    return rows;
}

export async function getTimelineReadings(connection, filters) {

    const {
        sessionId,
        sensorId,
        mode,
        limit,
        startReport,
        endReport,
        descending = false
    } = filters;

    const parameters = [sessionId];
    const conditions = [];

    let sql = `
        SELECT *
        FROM (
            SELECT
                recorded_at,

                TIMESTAMPDIFF(
                    SECOND,
                    MIN(recorded_at) OVER(),
                    recorded_at
                ) AS elapsed_seconds,

                sensor_id,
                report_key,

                CAST(
                    CONV(RIGHT(report_key, 8), 16, 10)
                    AS UNSIGNED
                ) AS report_number,

                DENSE_RANK() OVER (
                    ORDER BY report_key DESC
                ) AS report_rank,

                baseline_event,
                baseline_rms_adc,
                rms_adc,
                min_rms_adc,
                max_rms_adc

            FROM pa3_Ard_DualSound
            WHERE LEFT(report_key, 30) = ?

        ) AS ranked_reports
    `;

    // Filter by microphone
    if (sensorId !== "both") {
        conditions.push("sensor_id = ?");
        parameters.push(sensorId);
    }

    // Filter by most recent reports
    if (mode === "recent") {
        conditions.push("report_rank <= ?");
        parameters.push(limit);
    }

    // Filter by specific report range
    else if (mode === "range") {
        conditions.push("report_number BETWEEN ? AND ?");
        parameters.push(startReport, endReport);
    }

    // Retrieve the entire session
    else if (mode !== "all") {
        throw new Error("Invalid report selection mode.");
    }

    // Append any selected filtering conditions
    if (conditions.length > 0) {
        sql += " WHERE " + conditions.join(" AND ");
    }

    // Maintain chronological report order
    // Determine report sorting direction
    const sortDirection = descending ? "DESC" : "ASC";

    // Maintain microphone order within each report
    sql += ` ORDER BY report_key ${sortDirection}, sensor_id ASC;`;

    const [rows] = await connection.execute(sql, parameters);

    return rows;
}