import express from "express";
import { sendNotification }
    from "../services/notifications.js";

const router = express.Router();

// Send a manually requested notification
router.post("/", async (req, res) => {

    // Verify endpoint authorization
    if (
        !process.env.NOTIFICATION_ENDPOINT_KEY ||
        req.get("x-api-key") !==
            process.env.NOTIFICATION_ENDPOINT_KEY
    ) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized request."
        });
    }

    const { message, provider } = req.body ?? {};

    // Validate message
    if (
        typeof message !== "string" ||
        message.trim().length === 0 ||
        message.length > 160
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid notification message."
        });
    }

    // Validate requested provider
    const validProviders = [
        "twilio",
        "telegram",
        "both"
    ];

    if (
        provider !== undefined &&
        !validProviders.includes(provider)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid notification provider."
        });
    }

    try {

        const result = await sendNotification(
            message.trim(),
            provider
        );

        // Handle simultaneous provider results
        if (Array.isArray(result)) {

            const providers = ["twilio", "telegram"];

            const results = result.map((item, index) => ({
                provider: providers[index],
                success: item.status === "fulfilled"
            }));

            const successCount = results.filter(
                item => item.success
            ).length;

            return res.status(
                successCount === 0 ? 502 : 200
            ).json({
                success: successCount === results.length,
                partialSuccess: successCount === 1,
                results: results
            });
        }

        // Single provider succeeded
        return res.json({
            success: true,
            provider: provider ||
                process.env.NOTIFICATION_PROVIDER ||
                "telegram",
            message: "Notification submitted successfully."
        });

    } catch (error) {

        console.error(
            "Notification failed:",
            error.code || error.message
        );

        return res.status(502).json({
            success: false,
            message: "Notification submission failed."
        });
    }
});

export default router;