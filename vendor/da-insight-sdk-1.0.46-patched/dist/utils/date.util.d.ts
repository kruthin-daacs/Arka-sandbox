import { TimeGrain } from "../constants/date.constant";
export declare function generateDatePairs(range: any, period: any): any[];
export declare function getDateRange(timeRange: number, timeGrain: TimeGrain): {
    fromtime: string;
    totime: string;
};
export declare const stringifyDatePair: (dp: any) => string;
export declare const formatDatePair: (dp: any, period: any) => string;
export declare function formatDate(date: any, formatStr?: string): string;
export declare function groupDataByPeriod(entries: any, timeGrain: any, dateKey?: string): any;
export declare function getDatesWithDiff(gap?: number): {
    fromTime: string;
    toTime: string;
};
export declare function isDateGreaterOrEqual(d1: any, d2: any): boolean;
export declare function shortenDate(fromDateString: any, toDateString: any, timeGrain: any, dateFormat?: string): string;
export declare const getPeriodRanges: (cadence: any) => {
    label: string;
    value: TimeGrain;
}[];
export declare const getTimeRanges: (cadence: any) => {
    label: string;
    value: number;
}[];
export declare const getWeek: (date: any) => number;
export declare const monthsDifference: (date1: any, date2: any) => number;
export declare const weeksDifference: (date1: any, date2: any) => number;
export declare const daysDifference: (date1: any, date2: any) => number;
export declare const addMonths: (date: any, offset: any) => Date;
export declare const addWeeks: (date: any, offset: any) => Date;
export declare const addDays: (date: any, offset: any) => Date;
