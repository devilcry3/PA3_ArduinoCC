import pool from "../database/connection.js";

import {
    getPreviousBaselines,
    insertPair,
    isIdenticalSavedPair
} from "../database/soundReports.js";

// ============================================================================
// SAVE SENSOR REPORT
//
// New report:
// Begin transaction -> capture baselines -> insert -> commit.
//
// Retry:
// Roll back duplicate attempt -> verify stored pair.
//
// Returns the result without interacting directly with Express.
// ============================================================================
export async function saveSensorReport(reportKey, readings) {

    let connection;
    let transactionOpen = false;
    let previousBaselines = {};

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();
        transactionOpen = true;

        try {

            // Capture previous baseline values before insertion.
            try {
                previousBaselines = await getPreviousBaselines(
                    connection,
                    readings
                );
            } catch (error) {
                console.error(
                    "Baseline lookup failed:",
                    error.message
                );
            }

            // Insert both microphone readings.
            await insertPair(
                connection,
                reportKey,
                readings
            );

            await connection.commit();
            transactionOpen = false;

        } catch (error) {

            await connection.rollback();
            transactionOpen = false;

            if (error.code !== "ER_DUP_ENTRY") {
                throw error;
            }

            // Verify that the existing report matches the retry.
            const identical = await isIdenticalSavedPair(
                connection,
                reportKey,
                readings
            );

            if (identical) {
                console.log(
                    "Acknowledging saved retry:",
                    reportKey
                );

                return {
                    status: "duplicate"
                };
            }

            console.error(
                "Report key conflict:",
                reportKey
            );

            return {
                status: "conflict"
            };
        }

        console.log(
            "Saved microphone pair:",
            reportKey
        );

        return {
            status: "saved",
            previousBaselines
        };

    } catch (error) {

        if (connection && transactionOpen) {

            try {
                await connection.rollback();

            } catch (rollbackError) {

                console.error(
                    "Rollback failed:",
                    rollbackError.code ||
                    rollbackError.message
                );

                connection.destroy();
                connection = null;
            }
        }

        console.error(
            "Sound report failed:",
            error.code || error.message
        );

        // Allow the calling route to handle the failure.
        throw error;

    } finally {

        if (connection) {
            connection.release();
        }
    }
}