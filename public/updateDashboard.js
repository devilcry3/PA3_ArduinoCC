// Shared function for requesting dashboard data
async function requestDashboard(path) {

    const response = await fetch(`/api/dashboard/${path}`);

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data.error || `Dashboard request failed (HTTP ${response.status})`
        );
    }

    return data;
}


// Retrieve session summaries for static visualizations
export async function fetchSummaries() {

    const rows = await requestDashboard("summary");

    return rows.map(row => ({
        ...row,
        average_baseline: Number(row.average_baseline),
        baseline_changes: Number(row.baseline_changes)
    }));
}


// Retrieve available recording sessions
export function fetchSessions() {

    return requestDashboard("sessions");

}


// Retrieve filtered timeline readings
export async function fetchTimeline(filters) {

    const params = new URLSearchParams(filters);

    const data = await requestDashboard(`timeline?${params}`);

    return {
        ...data,

        readings: data.readings.map(row => ({
            ...row,

            report_number: Number(row.report_number),
            elapsed_seconds: Number(row.elapsed_seconds),
            baseline_rms_adc: Number(row.baseline_rms_adc),
            rms_adc: Number(row.rms_adc),
            min_rms_adc: Number(row.min_rms_adc),
            max_rms_adc: Number(row.max_rms_adc)

        }))
    };
}