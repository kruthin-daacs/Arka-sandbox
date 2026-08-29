export declare enum ChartTypes {
    BIGNUMBER = "BIGNUMBER",
    BIGNUMBERWITHTREND = "BIGNUMBERWITHTREND",
    MIXED = "MIXED",
    AREA = "AREA",
    BAR = "BAR",
    LINE = "LINE",
    RANKING = "RANKING",
    XMR = "XMR",
    PIVOT = "PIVOT",
    TABLE = "TABLE",
    FUNNEL = "FUNNEL"
}
export declare const ChartMap: {
    BIGNUMBER: import("react").FC<import("../components/Insight").IChartProps>;
    BIGNUMBERWITHTREND: import("react").FC<import("../components/Insight").IChartProps>;
    MIXED: import("react").FC<import("../components/Insight").IChartProps>;
    BAR: import("react").FC<import("../components/Insight").IChartProps>;
    LINE: import("react").FC<import("../components/Insight").IChartProps>;
    AREA: import("react").FC<import("../components/Insight").IChartProps>;
    RANKING: import("react").FC<import("../components/Insight").IChartProps>;
    XMR: import("react").FC<import("../components/Insight").IChartProps>;
    PIVOT: import("react").FC<import("../components/Insight").IChartProps>;
    TABLE: import("react").FC<import("../components/Insight").IChartProps>;
    FUNNEL: import("react").FC<import("../components/Insight").IChartProps>;
};
