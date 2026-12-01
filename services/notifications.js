import "dotenv/config";

import { sendSMS } from "./twilio.js";
import { sendTelegram } from "./telegram.js";

// Select and send a notification
export async function sendNotification(
    message,
    provider = process.env.NOTIFICATION_PROVIDER || "telegram"
) {

    // Use the trial template if necessary
    const smsMessage =
        process.env.TWILIO_TRIAL_MODE === "true"
            ? "sms_internal_alerts"
            : message;

    switch (provider) {

        case "twilio":

            return await sendSMS(
                process.env.MY_PHONE_NUMBER,
                smsMessage
            );

        case "telegram":

            return await sendTelegram(
                process.env.TELEGRAM_CHAT_ID,
                message
            );

        case "both":

            return await Promise.allSettled([

                sendSMS(
                    process.env.MY_PHONE_NUMBER,
                    smsMessage
                ),

                sendTelegram(
                    process.env.TELEGRAM_CHAT_ID,
                    message
                )

            ]);

        default:

            throw new Error(
                `Unsupported notification provider: ${provider}`
            );
    }
}