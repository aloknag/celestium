

export const AEON = "175k";
export const EPOCH = "358°";

// Table of Vernal Equinoxes (Start of Celestium Year)
// Format: UTC ISO Strings
export const EQUINOX_TABLE = [
    { year: 2024, timestamp: "2024-03-20T03:06:00Z" },
    { year: 2025, timestamp: "2025-03-20T09:01:00Z" },
    { year: 2026, timestamp: "2026-03-20T14:46:00Z" },
    { year: 2027, timestamp: "2027-03-20T20:25:00Z" },
    { year: 2028, timestamp: "2028-03-20T02:17:00Z" },
    // 2029 on: scripts/equinox-table.mjs. 2041 is there to close 2040 (the last row is only ever "next").
    { year: 2029, timestamp: "2029-03-20T08:02:00Z" },
    { year: 2030, timestamp: "2030-03-20T13:52:00Z" },
    { year: 2031, timestamp: "2031-03-20T19:41:00Z" },
    { year: 2032, timestamp: "2032-03-20T01:22:00Z" },
    { year: 2033, timestamp: "2033-03-20T07:23:00Z" },
    { year: 2034, timestamp: "2034-03-20T13:17:00Z" },
    { year: 2035, timestamp: "2035-03-20T19:03:00Z" },
    { year: 2036, timestamp: "2036-03-20T01:03:00Z" },
    { year: 2037, timestamp: "2037-03-20T06:50:00Z" },
    { year: 2038, timestamp: "2038-03-20T12:40:00Z" },
    { year: 2039, timestamp: "2039-03-20T18:32:00Z" },
    { year: 2040, timestamp: "2040-03-20T00:11:00Z" },
    { year: 2041, timestamp: "2041-03-20T06:07:00Z" },
];

export interface CelestiumDate {
    solarArc: string; // "360.000" or "NULL"
    rotation: string; // "180.000"
    lunarPhase: number; // 0-29
    isNull: boolean;
    countdown: string | null;
}
