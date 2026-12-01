import { sendNotification } from "./notifications.js";

// ============================================================================
// BASELINE FORMATTING
// ============================================================================

// Format baseline values to match database precision.
function formatBaseline(value) {
    return value == null
        ? "Unavailable"
        : Number(value).toFixed(3);
}

// ============================================================================
// BUILD AND SEND BASELINE ALERT
// ============================================================================

export async function sendBaselineAlert(
    readings,
    previousBaselines
) {

    const changes = readings.filter(
        row => row.baseline_event === "Change"
    );

    // No baseline changes, no notification.
    if (changes.length === 0) {
        return;
    }

    // Build a message for each changed sensor.
    const messages = changes.map(row => {

        const sensorName = row.sensor_id
            .replace("mic_", "")
            .toUpperCase();

        const oldBaseline = formatBaseline(
            previousBaselines[row.sensor_id]
        );

        const newBaseline = formatBaseline(
            row.baseline_rms_adc
        );

        return `Sensor ${sensorName} changed\n` +
               `Old Baseline: ${oldBaseline}\n` +
               `New Baseline: ${newBaseline}`;
    });

    // Combine multiple changes into one notification.
    const message = messages.join("\n\n");

    return await sendNotification(message);
}

// ============================================================================
// DISPATCH BASELINE ALERT
//
// Handles notification errors without interfering with sensor storage.
// ============================================================================

export async function dispatchBaselineAlert(
    readings,
    previousBaselines
) {

    try {

        const result = await sendBaselineAlert(
            readings,
            previousBaselines
        );

        // Handle results when both providers are requested.
        if (Array.isArray(result)) {

            const providers = ["twilio", "telegram"];

            result.forEach((item, index) => {

                if (item.status === "rejected") {
                    console.error(
                        providers[index],
                        "notification failed:",
                        item.reason?.message
                    );
                }
            });
        }

    } catch (error) {

        console.error(
            "Baseline notification failed:",
            error.message
        );
    }
}