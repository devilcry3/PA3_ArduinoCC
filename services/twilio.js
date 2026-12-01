import "dotenv/config";
import twilio from "twilio";

// Internal Twilio client
let client;

// Send an SMS through Twilio
export async function sendSMS(phoneNumber, message) {

    // Initialize the client when first needed
    if (!client) {
        client = twilio(
            process.env.TWILIO_ACCOUNT_SID,
            process.env.TWILIO_AUTH_TOKEN
        );
    }

    // Submit the SMS request
    const result = await client.messages.create({
        body: message,
        from: process.env.TWILIO_PHONE_NUMBER,
        to: phoneNumber
    });

    console.log("Twilio SMS submitted:", result.sid);

    return result;
}