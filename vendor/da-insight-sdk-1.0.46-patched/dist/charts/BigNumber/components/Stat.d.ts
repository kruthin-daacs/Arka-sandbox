import React from "react";
export type IStatProps = {
    label?: string;
    value: number;
    change: number;
    changeType: string;
    interval: string;
    align?: string;
    className?: string;
    font?: "small" | "medium" | "large";
    unit?: string;
    /** When provided, replaces the period chip and "vs {interval}" with this custom label. */
    periodLabel?: string;
    /** 4-line layout: current window description e.g. "April so far · Apr 1–4" or "March · complete". */
    currentWindowLabel?: string;
};
export declare const Stat: React.FC<IStatProps>;
