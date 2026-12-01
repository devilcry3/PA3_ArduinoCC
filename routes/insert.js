import express from "express";

import {
    SENSOR_IDS,
    validatePair,
    normalizeReading
} from "../validation/sensorValidation.js";

import {
    saveSensorReport
} from "../services/sensorReports.js";

import {
    dispatchBaselineAlert
} from "../services/baselineAlerts.js";

const router = express.Router();

// ============================================================================
// ACKNOWLEDGE REPORT
// ============================================================================

function acknowledgePair(res, reportKey, duplicate) {

    // Arduino checks this header before releasing its pending report.
    res.set("X-Report-Key", reportKey);

    return res.status(duplicate ? 200 : 201).json({
        message: duplicate
            ? "Report already saved."
            : "Both readings saved.",
        report_key: reportKey,
        duplicate
    });
}

// ============================================================================
// POST /api/sensor
//
// Validate -> save report -> acknowledge -> notify.
// ============================================================================

router.post("/", async (req, res) => {

    const validationError = validatePair(req.body);

    if (validationError) {
        return res.status(400).json({
            message: validationError
        });
    }

    const reportKey = req.body.report_key;

    // Always process microphones in the same order.
    const readings = SENSOR_IDS.map(id =>
        normalizeReading(
            req.body.readings.find(
                row => row.sensor_id === id
            )
        )
    );

    try {

        const result = await saveSensorReport(
            reportKey,
            readings
        );

        // Report key already exists with different data.
        if (result.status === "conflict") {
            return res.status(409).json({
                message:
                    "Report key exists with different or incomplete readings."
            });
        }

        // Identical retry: acknowledge without notifying again.
        if (result.status === "duplicate") {
            return acknowledgePair(
                res,
                reportKey,
                true
            );
        }

        // Acknowledge newly stored report.
        acknowledgePair(res, reportKey, false);

        // Dispatch notification independently.
        //         The notification function still executes, but Express doesn't wait for it to finish.
        // This is appropriate here because:
        // - The database transaction has already completed.
        // - The database connection has already been released.
        // - The Arduino has already been acknowledged.
        // - dispatchBaselineAlert() handles notification failures internally.
        void dispatchBaselineAlert(
            readings,
            result.previousBaselines
        );

        return;

    } catch (error) {

        // No X-Report-Key header on failure.
        return res.status(503).json({
            message:
                "Report not acknowledged; retry later."
        });
    }
});

export default router;