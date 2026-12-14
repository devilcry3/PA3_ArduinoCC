// ============================================================================
// 1. EXPRESS SETUP
// Arduino sends to this Oracle Cloud server on port 3000 at /api/sensor.
// ============================================================================
import "dotenv/config";
import express from "express";

import insertRouter from "./routes/insert.js";
import notifyRouter from "./routes/notify.js";
import dashboardRouter from "./routes/dashboardRoutes.js";

const app = express();

app.use(express.json({ limit: "16kb" }));
app.use(express.static("public"));
app.use("/api/dashboard", dashboardRouter);

// ============================================================================
// 2. ROUTES
// ============================================================================

// Arduino sensor data
app.use("/api/sensor", insertRouter);

// Manual notification requests
app.use("/api/notify", notifyRouter);

// Return JSON errors for malformed or oversized requests.
app.use((err, req, res, next) => {

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            message: "Invalid JSON body."
        });
    }

    if (err.type === "entity.too.large") {
        return res.status(413).json({
            message: "Request body is too large."
        });
    }

    console.error("Request error:", err.message);

    return res.status(500).json({
        message: "Server error."
    });
});

// ============================================================================
// 3. START SERVER
// ============================================================================
app.listen(3000, () => {

    console.log("Server running on port 3000");
    console.log("Sound reports: POST /api/sensor");
    console.log("Notifications: POST /api/notify");
    console.log("Session summaries: GET /api/dashboard/summary");
    console.log("Available sessions: GET /api/dashboard/sessions");
    console.log("Timeline readings: GET /api/dashboard/timeline");

});