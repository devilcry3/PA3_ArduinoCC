// =========================================
// Dashboard imports
// =========================================

import {
    fetchSummaries,
    fetchSessions,
    fetchTimeline
} from "./updateDashboard.js";


// =========================================s
// Shared variables and formatting
// =========================================

const $ = id => document.getElementById(id);

const tabs = [
    ...document.querySelectorAll('[role="tab"]')
];

const microphones = [
    {
        id: "mic_a0",
        name: "A0",
        color: "#176fa5"
    },
    {
        id: "mic_a5",
        name: "A5",
        color: "#b44e2b"
    }
];

const quantity = (n, word) =>
    Number(n).toLocaleString() +
    " " +
    word +
    (Number(n) === 1 ? "" : "s");

const localDate = value =>
    new Date(value).toLocaleString();

const rms = n =>
    n == null ? "—" : n.toFixed(3);


// =========================================
// Dashboard state
// =========================================

let view = "averages";

let groups = [];

let summaryError = false;

let summaryStatus = "Loading session summaries…";

let sessions = [];

let timeline = null;

let timelineStatus = "Loading recording sessions…";

let timelineError = false;

let requestNumber = 0;


// =========================================
// Retrieve static visualization information
// =========================================

async function loadSummaries() {

    try {

        const rows = await fetchSummaries();

        const grouped = new Map();

        // Group microphone readings by recording session
        for (const row of rows) {

            if (!grouped.has(row.session_id)) {

                grouped.set(row.session_id, {
                    started: localDate(row.session_start)
                });

            }

            grouped.get(row.session_id)[row.sensor_id] = row;

        }

        groups = [...grouped.values()];

        summaryStatus = groups.length
            ? ""
            : "No recording sessions found.";

    } catch (error) {

        summaryError = true;

        summaryStatus =
            "Could not load summaries. " + error.message;

    }

    if (view !== "timeline") {
        render();
    }

}


// =========================================
// Retrieve available recording sessions
// =========================================

async function loadSessions() {

    try {

        sessions = await fetchSessions();

        // Display the recording date while retaining
        // the original database session identifier

        $("session").replaceChildren(

            ...sessions.map(s =>

                new Option(
                    localDate(s.session_start),
                    s.session_id
                )

            )

        );

        if (!sessions.length) {

            timelineStatus = "No recording sessions found.";

        } else {

            $("apply").disabled = false;

            updateControls();

            timelineStatus = "";

        }

    } catch (error) {

        timelineError = true;

        timelineStatus =
            "Could not load recording sessions. " +
            error.message;

    }

    if (view === "timeline") {
        showTimeline();
    }

}


// =========================================
// Update available filter controls
// =========================================

function updateControls() {

    const session = sessions.find(
        s => s.session_id === $("session").value
    );

    // Display available reports and readings
    if (session) {

        $("available").textContent =

            quantity(session.total_reports, "report") +

            " · " +

            quantity(session.total_readings, "reading") +

            " · Reports " +

            session.first_report +

            "–" +

            session.last_report;

    }

    const range = $("mode").value === "range";

    const recent = $("mode").value === "recent";

    // Show and enable only applicable inputs

    $("recentInput").hidden =
        $("limit").disabled = !recent;

    $("startInput").hidden =
        $("startReport").disabled = !range;

    $("endInput").hidden =
        $("endReport").disabled = !range;

    $("rangeHint").hidden = !range;

}


// =========================================
// Handle changes to filter selections
// =========================================

function changeSelection() {

    // Invalidate any previous unfinished request
    requestNumber++;

    timeline = null;

    timelineError = false;

    timelineStatus =
        "Choose Apply filters to load this selection.";

    updateControls();

    render();

}


// =========================================
// Client-side positive integer validation
// =========================================

function reportInput(id) {

    const input = $(id);

    if (
        !/^\d+$/.test(input.value) ||
        !Number.isSafeInteger(Number(input.value)) ||
        Number(input.value) < 1
    ) {

        input.focus();

        throw new Error(
            "Enter a positive whole number for each report field."
        );

    }

    return input.value;

}


// =========================================
// Retrieve user-selected timeline readings
// =========================================

async function loadTimeline() {

    const currentRequest = ++requestNumber;

    timeline = null;

    timelineError = false;

    timelineStatus = "Loading readings…";

    render();

    try {

        // Establish common filter properties
        const filters = {

            sessionId: $("session").value,

            sensorId: $("sensor").value,

            mode: $("mode").value

        };

        // Apply most recent report limit
        if (filters.mode === "recent") {

            filters.limit = reportInput("limit");

        }

        // Apply specific report range
        else if (filters.mode === "range") {

            filters.startReport =
                reportInput("startReport");

            filters.endReport =
                reportInput("endReport");

        }

        // Retrieve filtered data from Express
        const result = await fetchTimeline(filters);

        // Ignore responses from outdated requests
        if (currentRequest !== requestNumber) {
            return;
        }

        timeline = result;

        timelineStatus = result.message || "";

        if (!result.readings.length && !timelineStatus) {

            timelineStatus =
                "No readings matched these filters.";

        }

    } catch (error) {

        if (currentRequest !== requestNumber) {
            return;
        }

        timelineError = true;

        timelineStatus = error.message;

    }

    if (view === "timeline") {
        render();
    }

}


// =========================================
// Display timeline information
// =========================================

function showTimeline() {

    if (!timeline && !timelineStatus && sessions.length) {

        loadTimeline();

    } else {

        render();

    }

}


// =========================================
// Shared SVG creation functions
// =========================================

function svg(tag, attrs, content) {

    const element = document.createElementNS(
        "http://www.w3.org/2000/svg",
        tag
    );

    for (const [name, value] of Object.entries(attrs)) {

        element.setAttribute(name, value);

    }

    if (content !== undefined) {

        element.textContent = content;

    }

    $("plot").append(element);

    return element;

}


// Create SVG text labels

function label(x, y, text, anchor = "middle") {

    return svg(
        "text",
        {
            x,
            y,
            "text-anchor": anchor
        },
        text
    );

}


// =========================================
// Shared table creation function
// =========================================

function table(caption, headers, rows) {

    $("caption").textContent = caption;

    $("head").replaceChildren();

    $("rows").replaceChildren();

    const heading = $("head").insertRow();

    // Create table headers
    for (const header of headers) {

        const th = document.createElement("th");

        th.scope = "col";

        th.textContent = header;

        heading.append(th);

    }

    // Create table rows
    for (const values of rows) {

        const row = $("rows").insertRow();

        for (const value of values) {

            row.insertCell().textContent = value;

        }

    }

}


// =========================================
// Shared graph grid and vertical axis
// =========================================

function drawGrid(maximum, changes, minWidth) {

    const plot = $("plot");

    plot.style.minWidth = minWidth + "px";

    const width = Math.round(
        plot.getBoundingClientRect().width
    );

    const top = 29;

    const base = 235;

    const left = 44;

    const right = width - 16;

    // Determine vertical axis increments
    const step = changes ? 1 : 5;

    const tick = Math.max(
        step,
        step * Math.ceil(maximum / (4 * step))
    );

    // Convert numerical value into vertical position
    const y = value =>
        base - (value / (4 * tick)) * (base - top);

    plot.setAttribute(
        "viewBox",
        "0 0 " + width + " 300"
    );

    plot.setAttribute(
        "aria-label",
        $("title").textContent +
        ". " +
        $("count").textContent
    );

    // Draw grid lines and numerical labels
    for (let i = 0; i <= 4; i++) {

        const height = y(i * tick);

        svg("line", {

            x1: left,

            x2: right,

            y1: height,

            y2: height,

            stroke: "#dce2df"

        });

        label(
            left - 8,
            height + 4,
            i * tick,
            "end"
        );

    }

    return {
        left,
        right,
        base,
        y
    };

}


// =========================================
// Static bar graph visualizations
// =========================================

function drawSummary(changes) {

    // Select the appropriate database property
    const field = changes
        ? "baseline_changes"
        : "average_baseline";

    // Group values by microphone
    const values = groups.map(group =>

        microphones.map(mic =>
            group[mic.id]?.[field] ?? null
        )

    );

    $("count").textContent =
        quantity(groups.length, "session") +
        " · Newest first";

    // Determine maximum graph value
    const maximum = values.flat().reduce(

        (max, v) => Math.max(max, v ?? 0),

        0

    );

    const {
        left,
        right,
        base,
        y
    } = drawGrid(

        maximum,
        changes,
        60 + groups.length * 88

    );

    const spacing = (right - left) / groups.length;

    const bar = Math.min(44, spacing * 0.35);

    // Draw paired microphone bars
    values.forEach((pair, i) => {

        const center = left + (i + 0.5) * spacing;

        pair.forEach((value, m) => {

            if (value == null) {
                return;
            }

            const x = center + (
                m === 0 ? -bar - 2 : 2
            );

            svg("rect", {

                x,

                y: y(value),

                width: bar,

                height: base - y(value),

                fill: microphones[m].color,

                rx: 2

            });

            label(

                x + bar / 2,

                y(value) - 6,

                changes ? value : value.toFixed(1)

            );

        });

        // Session label underneath each pair
        label(

            center,

            base + 24,

            "S" + (i + 1)

        );

    });

    // Generate numerical summary table
    table(

        changes
            ? "Recorded change counts"
            : "Mean baseline in RMS ADC counts",

        [
            "Session",
            "Started (local)",
            "A0",
            "A5"
        ],

        values.map((pair, i) => [

            "S" + (i + 1),

            groups[i].started,

            ...pair.map(v =>
                changes ? v ?? "—" : rms(v)
            )

        ])

    );

}


// =========================================
// Elapsed time formatting
// =========================================

function elapsedLabel(seconds) {

    const pad = n =>
        String(n).padStart(2, "0");

    return [

        Math.floor(seconds / 3600),

        Math.floor(seconds / 60) % 60,

        seconds % 60

    ].map(pad).join(":");

}


// =========================================
// Dynamic horizontal axis
// =========================================

function horizontalAxis(rows, grid) {

    const axis = $("axis").value;

    const recorded = axis === "recorded_at";

    // Select the requested horizontal axis property
    const value = row => recorded
        ? Date.parse(row.recorded_at)
        : row[axis];

    let low = Infinity;

    let high = -Infinity;

    // Identify minimum and maximum values
    for (const row of rows) {

        const n = value(row);

        low = Math.min(low, n);

        high = Math.max(high, n);

    }

    // Determine ascending or descending direction
    const from = timeline.descending ? high : low;

    const to = timeline.descending ? low : high;

    const {
        left,
        right,
        base
    } = grid;

    // Convert the selected value into an X coordinate
    const x = n => from === to

        ? (left + right) / 2

        : left + 7 +
        (right - left - 14) *
        (n - from) /
        (to - from);

    const ticks = [from, to];

    // Add a middle label when sufficient space exists
    if (

        right - left >
        (axis === "report_number" ? 180 : 310)

        &&

        Math.abs(to - from) >=
        (recorded ? 2000 : 2)

    ) {

        ticks.splice(
            1,
            0,
            Math.round((from + to) / 2)
        );

    }

    // Handle a single selected report
    if (from === to) {

        ticks.pop();

    }

    // Draw horizontal axis labels
    for (const n of ticks) {

        const align = from === to

            ? "middle"

            : n === from

                ? "start"

                : n === to

                    ? "end"

                    : "middle";

        let text = n;

        if (recorded) {

            text = new Date(n).toLocaleTimeString();

        }

        if (axis === "elapsed_seconds") {

            text = elapsedLabel(n);

        }

        label(

            x(n),

            base + 23,

            text,

            align

        );

    }

    // Determine horizontal axis caption
    let caption = $("axis").selectedOptions[0].text;

    if (recorded) {

        const first = new Date(from).toLocaleDateString();

        const last = new Date(to).toLocaleDateString();

        caption =

            "Local time · " +

            first +

            (first === last ? "" : " → " + last);

    }

    if (axis === "elapsed_seconds") {

        caption = "Elapsed since session start (h:mm:ss)";

    }

    label(

        (left + right) / 2,

        base + 51,

        caption

    );

    return row => x(value(row));

}


// =========================================
// Reading hover and touch tooltip
// =========================================

function enableReadingHover(points) {

    const plot = $("plot");

    const tip = $("tip");

    let active;

    // Remove previous marker highlighting
    function hide() {

        if (active) {

            active.marker.removeAttribute("stroke");

        }

        active = null;

        tip.hidden = true;

    }

    // Locate the nearest reading
    function show(event) {

        const pointer = new DOMPoint(

            event.clientX,

            event.clientY

        ).matrixTransform(

            plot.getScreenCTM().inverse()

        );

        let closest = null;

        let distance = 12;

        for (const point of points) {

            if (Math.abs(pointer.x - point.x) > distance) {

                continue;

            }

            const gap = Math.hypot(

                pointer.x - point.x,

                pointer.y - point.y

            );

            if (gap <= distance) {

                closest = point;

                distance = gap;

            }

        }

        if (active === closest) {

            return;

        }

        hide();

        if (!closest) {

            return;

        }

        active = closest;

        // Highlight the selected marker
        active.marker.setAttribute(

            "stroke",

            active.color

        );

        active.marker.setAttribute(

            "stroke-width",

            3

        );

        // Display the exact RMS reading
        // Display the exact RMS reading and selected horizontal value
        const axis = $("axis").value;

        const row = active.row;

        // Default horizontal axis information
        let xLabel = "Report " + row.report_number;

        // Display elapsed time relative to session start
        if (axis === "elapsed_seconds") {

            xLabel = "Elapsed " + elapsedLabel(row.elapsed_seconds);

        }

        // Display recorded date and local time
        else if (axis === "recorded_at") {

            xLabel = "Local " + localDate(row.recorded_at);

        }

        // Build two-line tooltip with microphone, RMS and X-axis value
// Display percentage information for the combined graph
if (view === "deviation") {

    tip.replaceChildren(

        active.mic + " · " + percentLabel(row.percent),

        document.createElement("br"),

        "Elapsed " + elapsedLabel(row.elapsed_seconds),

        document.createElement("br"),

        localDate(row.recorded_at)

    );

} else {

    // Preserve original two-line timeline tooltip
    // with microphone, RMS and X-axis value
    tip.replaceChildren(

        active.mic + " · RMS " + rms(active.value),

        document.createElement("br"),

        xLabel

    );

}

        // Match tooltip color to the selected microphone
        tip.style.backgroundColor = active.color;

        tip.hidden = false;

        // Prevent tooltip from extending beyond graph
        const margin = tip.offsetWidth / 2 + 2;

        const position = Math.max(

            margin,

            Math.min(
                plot.clientWidth - margin,
                active.x
            )

        );

        // Calculate position using actual tooltip height
        const above = active.y - tip.offsetHeight - 10;

        tip.style.left = position + "px";

        // Position below the marker if insufficient space exists above
        tip.style.top = (

            above >= 0

                ? above

                : active.y + 10

        ) + "px";

    }

    plot.onpointermove = plot.onpointerdown = show;

    plot.onpointerleave = plot.onpointercancel = hide;

}


// =========================================
// Dynamic timeline visualization
// =========================================

function drawTimeline() {

    const rows = timeline.readings;

    // Count unique reports independently from readings
    const reports = new Set(

        rows.map(r => r.report_number)

    );

    $("count").textContent =

        quantity(reports.size, "report") +

        " · " +

        quantity(rows.length, "reading");

    // Determine maximum vertical graph value
    const maximum = rows.reduce(

        (max, r) => Math.max(

            max,

            r.rms_adc,

            r.baseline_rms_adc

        ),

        0

    );

    const grid = drawGrid(maximum, false, 280);

    const x = horizontalAxis(rows, grid);

    const y = grid.y;

    const points = [];

    const stats = [];

    // Reduce marker size for larger datasets
    const size = reports.size > 300 ? 2 : 4;

    // Draw each microphone independently
    for (const mic of microphones) {

        const series = rows.filter(

            r => r.sensor_id === mic.id

        );

        if (!series.length) {

            continue;

        }

        // Preserve chronological baseline transitions
        // when displaying a descending horizontal axis
        if (timeline.descending) {

            series.reverse();

        }

        // Construct stepped baseline
        const path = series.map((r, index) =>

            index === 0

                ? "M " +
                x(r) +
                " " +
                y(r.baseline_rms_adc)

                : "H " +
                x(r) +
                " V " +
                y(r.baseline_rms_adc)

        ).join(" ");

        // Handle a single report
        if (series.length === 1) {

            const row = series[0];

            svg("line", {

                x1: x(row) - 9,

                x2: x(row) + 9,

                y1: y(row.baseline_rms_adc),

                y2: y(row.baseline_rms_adc),

                stroke: mic.color,

                "stroke-width": 2.4

            });

        } else {

            svg("path", {

                d: path,

                fill: "none",

                stroke: mic.color,

                "stroke-width": 2.4

            });

        }

        // Initialize numerical statistics
        let lowest = Infinity;

        let highest = -Infinity;

        let sum = 0;

        // Draw individual microphone readings
        for (const row of series) {

            lowest = Math.min(

                lowest,

                row.min_rms_adc

            );

            highest = Math.max(

                highest,

                row.max_rms_adc

            );

            sum += row.rms_adc;

            const px = x(row);

            const py = y(row.rms_adc);

            // A0 uses circles
            // A5 uses triangles
            const marker = mic.id === "mic_a0"

                ? svg("circle", {

                    cx: px,

                    cy: py,

                    r: size,

                    fill: mic.color

                })

                : svg("polygon", {

                    points: `${px},${py - size - 1} ${px + size + 0.5},${py + size} ${px - size - 0.5},${py + size}`,

                    fill: mic.color

                });

            // Store marker information for hover effects
            // Store marker information for hover effects
            points.push({

                marker,

                x: px,

                y: py,

                value: row.rms_adc,

                color: mic.color,

                // Retain original reading information
                row,

                // Retain microphone display name
                mic: mic.name

            });

        }

        // Store statistics for the selected readings
        stats.push([

            mic.name,

            rms(lowest),

            rms(sum / series.length),

            rms(highest)

        ]);

    }

    enableReadingHover(points);

    // Display statistics beneath the graph
    table(

        "Visible readings in RMS ADC counts",

        [
            "Mic",
            "Lowest",
            "Average RMS",
            "Highest"
        ],

        stats

    );

}


// =========================================
// Render selected visualization
// =========================================

function render() {

    const dynamic = view === "timeline";

    const changes = view === "changes";

    const plot = $("plot");

    // Clear previous hover events and graph elements
    plot.onpointermove = plot.onpointerdown = null;

    plot.onpointerleave = plot.onpointercancel = null;

    $("tip").hidden = true;

    plot.replaceChildren();

    $("viewport").scrollLeft = 0;

    // Show microphone selection for the percentage graph
    $("deviationControl").hidden = view !== "deviation";

    // Render percentage deviation visualization
    if (view === "deviation") {

        drawDeviations();

        return;

    }

    // Update graph title
    $("title").textContent = dynamic

        ? "Readings against baseline"

        : changes

            ? "Baseline changes by session"

            : "Average baseline by session";

    // Update graph description
    $("description").textContent = dynamic

        ? "Steps show the baseline. Hover over a marker or tap it for the exact RMS reading."

        : changes

            ? "Each bar counts the baseline adjustments recorded by one microphone."

            : "Each pair of bars compares the two microphones during the same recording.";

    // Update measurement units
    $("unit").textContent = changes

        ? "Recorded changes"

        : "Sound level · RMS ADC counts";

    // Show filter controls only for the timeline
    $("controls").hidden = !dynamic;

    // Show only the selected microphone legends
    $("key0").hidden =

        dynamic && $("sensor").value === "mic_a5";

    $("key5").hidden =

        dynamic && $("sensor").value === "mic_a0";

    // Determine applicable notification
    const notice = $("notice");

    const message = dynamic

        ? timelineStatus

        : summaryStatus;

    notice.textContent = message;

    notice.hidden = !message;

    const failed = dynamic

        ? timelineError

        : summaryError;

    notice.className = failed

        ? "error"

        : dynamic && timeline

            ? "warning"

            : "info";

    // Avoid rendering graphs with empty datasets
    const empty = dynamic

        ? !timeline?.readings.length

        : !groups.length;

    $("chart").hidden = $("results").hidden = empty;

    if (empty) {

        return;

    }

    // Draw the requested graph
    if (dynamic) {

        drawTimeline();

    } else {

        drawSummary(changes);

    }

}


// =========================================
// Handle visualization tab selection
// =========================================

function selectView(id) {

    view = id;

    $("desk").dataset.view = id;

    $("panel").setAttribute(

        "aria-labelledby",

        id

    );

    for (const tab of tabs) {

        tab.setAttribute(

            "aria-selected",

            String(tab.id === id)

        );

        tab.tabIndex = tab.id === id ? 0 : -1;

    }

    if (view === "timeline") {

        showTimeline();

    } else {

        render();

    }

}


// =========================================
// Initialize dashboard
// =========================================

export function initDashboard() {

    // Establish mouse and keyboard tab navigation
    tabs.forEach((tab, index) => {

        tab.onclick = () => selectView(tab.id);

        tab.onkeydown = event => {

            const destinations = {

                ArrowRight: (index + 1) % tabs.length,

                ArrowLeft: (index + tabs.length - 1) % tabs.length,

                Home: 0,

                End: tabs.length - 1

            };

            const next = tabs[destinations[event.key]];

            if (!next) {

                return;

            }

            event.preventDefault();

            next.focus();

            selectView(next.id);

        };

    });

    // Handle dropdown selection changes
    for (const id of ["session", "sensor", "mode"]) {

        $(id).onchange = changeSelection;

    }

    // Handle numerical input changes
    for (const id of [

        "limit",

        "startReport",

        "endReport"

    ]) {

        $(id).oninput = changeSelection;

    }

    // Changing the horizontal axis only redraws
    // the existing data without another SQL query
    $("axis").onchange = render;
    // Redraw percentage graph using selected microphone
$("deviationSensor").onchange = render;

    // Retrieve readings when Apply filters is pressed
    $("controls").onsubmit = event => {

        event.preventDefault();

        loadTimeline();

    };

    // Redraw graphs when browser width changes
    let frame;

    let lastWidth = window.innerWidth;

    window.addEventListener("resize", () => {

        if (lastWidth === window.innerWidth) {

            return;

        }

        lastWidth = window.innerWidth;

        cancelAnimationFrame(frame);

        frame = requestAnimationFrame(render);

    });

    // Set initial visualization and retrieve database data
    selectView("averages");

    loadSummaries();

    loadSessions();

}

// =========================================
// Percentage deviation visualization
// =========================================

let deviationRows = null;

let deviationMessage = "Loading all recording sessions…";


// =========================================
// Retrieve readings from all sessions
// =========================================

async function loadDeviations() {

    // Prevent duplicate requests during a redraw
    deviationRows = [];

    try {

        // Reuse previously retrieved sessions when available
        const list = sessions.length
            ? sessions
            : await fetchSessions();

        const rows = [];

        // Retrieve each session using the existing timeline endpoint
        for (const session of list) {

            const result = await fetchTimeline({

                sessionId: session.session_id,
                sensorId: "both",
                mode: "all"

            });

            // Calculate deviation for each individual reading
            for (const row of result.readings) {

                const base = row.baseline_rms_adc;

                // Prevent division by zero or invalid baselines
                if (base <= 0 || !Number.isFinite(base)) {
                    continue;
                }

                rows.push({

                    // Preserve original database information
                    ...row,

                    // Calculate percentage above or below baseline
                    percent: 100 * (row.rms_adc - base) / base

                });

            }

        }

        // Store results for subsequent graph updates
        deviationRows = rows;

        deviationMessage = "No readings with a valid baseline.";

    } catch (error) {

        deviationMessage =
            "Unable to load all sessions. " + error.message;

    }

    // Prevent overwriting another selected visualization
    if (view === "deviation") {
        render();
    }

}


// =========================================
// Format positive and negative percentages
// =========================================

function percentLabel(value) {

    return (value > 0 ? "+" : "") +
        value.toFixed(2) +
        "%";

}


// =========================================
// Draw percentage deviation scatter plot
// =========================================

function drawDeviations() {

    // Retrieve information when first opening this tab
    if (deviationRows === null) {
        loadDeviations();
    }

    const sensor = $("deviationSensor").value;

    // Filter cached readings by microphone
    const rows = deviationRows.filter(

        r => sensor === "both" || r.sensor_id === sensor

    );


    // =====================================
    // Configure graph information
    // =====================================

    $("title").textContent =
        "Percentage above baseline";

    $("description").textContent =
        "All sessions start at zero elapsed time. " +
        "Negative values are below baseline.";

    $("unit").textContent =
        "RMS change from baseline (%)";

    // Hide timeline-specific controls
    $("controls").hidden = true;

    // Display applicable microphone legends
    $("key0").hidden = sensor === "mic_a5";

    $("key5").hidden = sensor === "mic_a0";

    // Handle loading and unavailable data
    $("notice").className = "info";

    $("notice").textContent =
        rows.length ? "" : deviationMessage;

    $("notice").hidden = rows.length > 0;

    $("chart").hidden =
        $("results").hidden = !rows.length;

    if (!rows.length) {
        return;
    }

    $("count").textContent =
        quantity(rows.length, "reading");


    // =====================================
    // Establish graph dimensions
    // =====================================

    const plot = $("plot");

    plot.style.minWidth = "300px";

    const width = Math.round(
        plot.getBoundingClientRect().width
    );

    plot.setAttribute(
        "viewBox",
        "0 0 " + width + " 330"
    );

    plot.setAttribute(
        "aria-label",
        "RMS percentage above baseline by elapsed time"
    );


    // =====================================
    // Calculate horizontal and vertical scales
    // =====================================

    // Use all readings to maintain consistent graph scales
    // when switching between microphones

    const duration = deviationRows.reduce(

        (n, r) => Math.max(n, r.elapsed_seconds),

        0

    );

    const peak = deviationRows.reduce(

        (n, r) => Math.max(n, r.percent),

        0

    );

    // Calculate vertical increments
    const step = Math.max(

        25,

        Math.ceil(peak / 100) * 25

    );

    const top = step * 4;

    // Convert elapsed time into horizontal coordinates
    const x = t =>
        64 + (width - 82) * t / (duration || 1);

    // Convert percentage into vertical coordinates
    // Minimum possible deviation is negative 100 percent
    const y = p =>
        263 - (p + 100) * 240 / (top + 100);


    // =====================================
    // Draw vertical percentage scale
    // =====================================

    for (const p of [

        -100,
        0,
        step,
        2 * step,
        3 * step,
        top

    ]) {

        svg("line", {

            x1: 58,

            x2: width - 12,

            y1: y(p),

            y2: y(p),

            // Emphasize the established baseline
            stroke: p === 0 ? "#172d37" : "#dce2df",

            "stroke-width": p === 0 ? 2 : 1

        });

        label(

            52,

            y(p) + 4,

            p + "%",

            "end"

        );

    }


    // =====================================
    // Draw horizontal elapsed time scale
    // =====================================

    label(

        x(0),

        287,

        "00:00:00",

        "start"

    );

    if (duration) {

        label(

            x(duration),

            287,

            elapsedLabel(duration),

            "end"

        );

    }

    // Include midpoint on wider displays
    if (width > 480 && duration > 1) {

        const middle = Math.round(duration / 2);

        label(

            x(middle),

            287,

            elapsedLabel(middle)

        );

    }

    label(

        width / 2,

        316,

        "Elapsed since each session started"

    );


    // =====================================
    // Draw microphone readings
    // =====================================

    const points = [];

    const stats = [];

    for (const mic of microphones) {

        const series = rows.filter(

            r => r.sensor_id === mic.id

        );

        if (!series.length) {
            continue;
        }

        let low = Infinity;

        let high = -Infinity;

        let sum = 0;


        for (const row of series) {

            const px = x(row.elapsed_seconds);

            const py = y(row.percent);

            // Transparency allows overlapping readings
            // to indicate areas of greater concentration
            const style = {

                fill: mic.color,

                "fill-opacity": 0.48

            };

            // Preserve existing microphone marker shapes
            const marker = mic.id === "mic_a0"

                ? svg("circle", {

                    cx: px,

                    cy: py,

                    r: 2.5,

                    ...style

                })

                : svg("polygon", {

                    points: `${px},${py - 3} ${px + 3},${py + 2} ${px - 3},${py + 2}`,

                    ...style

                });

            // Retain reading information for hover effects
            points.push({

                marker,

                row,

                x: px,

                y: py,

                mic: mic.name,

                color: mic.color,

                value: row.rms_adc

            });

            // Calculate percentage statistics
            low = Math.min(low, row.percent);

            high = Math.max(high, row.percent);

            sum += row.percent;

        }

        // Store statistics for each microphone
        stats.push([

            mic.name,

            percentLabel(low),

            percentLabel(sum / series.length),

            percentLabel(high)

        ]);

    }

    // Enable existing tooltip functionality
    enableReadingHover(points);

    // Display numerical percentage statistics
    table(

        "Percentage change across all readings",

        [
            "Mic",
            "Lowest",
            "Average",
            "Highest"
        ],

        stats

    );

}