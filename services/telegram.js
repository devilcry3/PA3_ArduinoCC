import "dotenv/config";

// Send a Telegram notification
export async function sendTelegram(chatID, message) {

    const token = process.env.TELEGRAM_BOT_TOKEN;

    if (!token || !chatID) {
        throw new Error("Telegram credentials are missing.");
    }

    const url =
        `https://api.telegram.org/bot${token}/sendMessage`;

    // Submit the Telegram API request
    const response = await fetch(url, {
        method: "POST",

        headers: {
            "Content-Type": "application/json"
        },

        body: JSON.stringify({
            chat_id: chatID,
            text: message
        }),

        signal: AbortSignal.timeout(10000)
    });

    const result = await response.json();

    // Check whether Telegram accepted the request
    if (!response.ok || !result.ok) {
        throw new Error(
            result.description || "Telegram notification failed."
        );
    }

    console.log(
        "Telegram message submitted:",
        result.result.message_id
    );

    return result;
}