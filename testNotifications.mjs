import { sendNotification }
    from "./services/notifications.js";

const provider = process.argv[2] || "telegram";

try {

    const result = await sendNotification(
        "Arduino Dual Sound Monitor: Test notification.",
        provider
    );

    if (Array.isArray(result)) {

        const providers = ["twilio", "telegram"];

        result.forEach((item, index) => {

            if (item.status === "fulfilled") {

                console.log(
                    providers[index],
                    "submitted successfully."
                );

            } else {

                console.error(
                    providers[index],
                    "failed:",
                    item.reason?.message
                );

                process.exitCode = 1;
            }
        });

    } else {

        console.log(
            provider,
            "submitted successfully."
        );
    }

} catch (error) {

    console.error(
        "Notification failed:",
        error.message
    );

    if (error.code) {
        console.error("Error code:", error.code);
    }

    process.exitCode = 1;
}