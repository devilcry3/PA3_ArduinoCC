import express from "express";

import pool from "../database/connection.js";

import {
    getSessionSummaries,
    getSessionOptions,
    getTimelineReadings
} from "../database/sensorQueries.js";

import {
    validateReportLimit,
    validateReportRange,
    validateSensorSelection,
    validateReportMode,
    validateSession
} from "../validation/filterValidation.js";

const router = express.Router();

// Retrieve session summaries for static visualizations
router.get("/summary", async (req, res, next) => {

    try {

        const summaries = await getSessionSummaries(pool);

        return res.status(200).json(summaries);

    } catch (error) {
        next(error);
    }

});

// Retrieve available sessions and report boundaries
router.get("/sessions", async (req, res, next) => {

    try {

        const sessions = await getSessionOptions(pool);

        return res.status(200).json(sessions);

    } catch (error) {
        next(error);
    }

});

// Retrieve filtered timeline readings
router.get("/timeline", async (req, res, next) => {

    try {

        // Retrieve user-selected filters
        const {
            sessionId,
            sensorId,
            mode,
            limit,
            startReport,
            endReport
        } = req.query;

        // Validate microphone selection
        const sensorResult = validateSensorSelection(sensorId);

        if (!sensorResult.valid) {
            return res.status(400).json({
                error: sensorResult.error
            });
        }

        // Validate report selection mode
        const modeResult = validateReportMode(mode);

        if (!modeResult.valid) {
            return res.status(400).json({
                error: modeResult.error
            });
        }

        // Retrieve and validate available sessions
        const sessions = await getSessionOptions(pool);

        const sessionResult = validateSession(
            sessionId,
            sessions
        );

        if (!sessionResult.valid) {
            return res.status(400).json({
                error: sessionResult.error
            });
        }

        const session = sessionResult.session;

        // Establish common query filters
        const filters = {
            sessionId,
            sensorId,
            mode,
            descending: false
        };

        let message = null;
        let adjusted = false;

        // Validate most recent report selection
        if (mode === "recent") {

            const limitResult = validateReportLimit(
                limit,
                session.total_reports
            );

            if (!limitResult.valid) {
                return res.status(400).json({
                    error: limitResult.error
                });
            }

            filters.limit = limitResult.limit;

            message = limitResult.message;
            adjusted = limitResult.adjusted;
        }

        // Validate specific report range
        else if (mode === "range") {

            const rangeResult = validateReportRange(
                startReport,
                endReport,
                session.first_report,
                session.last_report
            );

            if (!rangeResult.valid) {
                return res.status(400).json({
                    error: rangeResult.error
                });
            }

            // Requested range contains no available reports
            if (rangeResult.empty) {
                return res.status(200).json({
                    readings: [],
                    message: rangeResult.message,
                    descending: rangeResult.descending,
                    adjusted: false
                });
            }

            filters.startReport = rangeResult.startReport;
            filters.endReport = rangeResult.endReport;
            filters.descending = rangeResult.descending;

            message = rangeResult.message;
            adjusted = rangeResult.adjusted;
        }

        // Retrieve readings using validated filters
        const readings = await getTimelineReadings(
            pool,
            filters
        );

        // Return readings and applicable notifications
        return res.status(200).json({
            readings,
            message,
            descending: filters.descending,
            adjusted
        });

    } catch (error) {
        next(error);
    }

});

export default router;