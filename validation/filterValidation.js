

function isPositiveInteger(value) {

    if (typeof value !== "string" && typeof value !== "number") {
        return false;
    }

    if (!/^\d+$/.test(String(value))) {
        return false;
    }

    const number = Number(value);

    return Number.isSafeInteger(number) && number > 0;
}


export function validateReportLimit(limit, totalReports) {

    if (!isPositiveInteger(limit)) {
        return {
            valid: false,
            error: "Report limit must be a positive whole number."
        };
    }

    const requestedLimit = Number(limit);
    const availableReports = Number(totalReports);

    if (requestedLimit > availableReports) {
        return {
            valid: true,
            requestedLimit: requestedLimit,
            limit: availableReports,
            adjusted: true,
            message: `Displaying all available reports. Only ${availableReports} of the requested ${requestedLimit} reports exist for the selected session.`
        };
    }

    return {
        valid: true,
        requestedLimit: requestedLimit,
        limit: requestedLimit,
        adjusted: false,
        message: null
    };
}


export function validateReportRange(
    startReport,
    endReport,
    firstReport,
    lastReport
) {

    // Validate user input
    if (!isPositiveInteger(startReport) ||
        !isPositiveInteger(endReport)) {

        return {
            valid: false,
            error: "Both report numbers must be positive whole numbers."
        };
    }

    const start = Number(startReport);
    const end = Number(endReport);

    // Determine sorting direction
    const descending = start > end;

    // Determine requested boundaries
    const requestedLow = Math.min(start, end);
    const requestedHigh = Math.max(start, end);

    // Restrict boundaries to available reports
    const low = Math.max(requestedLow, firstReport);
    const high = Math.min(requestedHigh, lastReport);

    // Check for completely unavailable ranges
    if (low > high) {
        return {
            valid: true,
            empty: true,
            descending,
            message: `No reports in the requested range. This session spans reports ${firstReport} to ${lastReport}.`
        };
    }

    // Determine whether adjustment was required
    const adjusted = low !== requestedLow ||
                     high !== requestedHigh;

    const messages = [];

    // Descending order notification
    if (descending) {
        messages.push(
            "Heads up! Reports are in descending order, from newest to oldest."
        );
    }

    // Partial availability notification
    if (adjusted) {
        messages.push(
            `Only reports ${descending ? high : low} to ${descending ? low : high} are within this session's range.`
        );
    }

    return {
        valid: true,
        empty: false,
        startReport: low,
        endReport: high,
        descending,
        adjusted,
        message: messages.join(" ") || null
    };
}

export function validateSensorSelection(sensorId) {

    const validSensors = [
        "both",
        "mic_a0",
        "mic_a5"
    ];

    if (!validSensors.includes(sensorId)) {
        return {
            valid: false,
            error: "Invalid microphone selection."
        };
    }

    return {
        valid: true,
        sensorId: sensorId
    };
}

export function validateReportMode(mode) {

    const validModes = [
        "all",
        "recent",
        "range"
    ];

    if (!validModes.includes(mode)) {
        return {
            valid: false,
            error: "Invalid report selection mode."
        };
    }

    return {
        valid: true,
        mode: mode
    };
}

export function validateSession(sessionId, sessions) {

    // Verify that a session ID was provided
    if (typeof sessionId !== "string" || sessionId.trim() === "") {
        return {
            valid: false,
            error: "A session must be selected."
        };
    }

    // Locate the requested session
    const session = sessions.find(
        entry => entry.session_id === sessionId
    );

    // Verify that the session exists
    if (!session) {
        return {
            valid: false,
            error: "The selected session does not exist."
        };
    }

    // Return the matching session information
    return {
        valid: true,
        session: session
    };
}