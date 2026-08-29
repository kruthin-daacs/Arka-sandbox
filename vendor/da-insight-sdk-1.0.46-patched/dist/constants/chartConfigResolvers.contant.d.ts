import { ChartTypes } from "./charts.constant";
export declare const ChartConfigResolverMap: {
    BIGNUMBER: (metrics: import("../components/Insight").IMetric[]) => Promise<import("../components/Insight").IChartConfig>;
    BIGNUMBERWITHTREND: (metrics: import("../components/Insight").IMetric[]) => Promise<import("../components/Insight").IChartConfig>;
    MIXED: (metrics: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters, dimensionValuesResolver: import("../components/Insight").IDimensionValuesResolver, type: ChartTypes) => Promise<import("../components/Insight").IChartConfig>;
    BAR: (metrics: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters, dimensionValuesResolver: import("../components/Insight").IDimensionValuesResolver, type: ChartTypes) => Promise<import("../components/Insight").IChartConfig>;
    LINE: (metrics: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters, dimensionValuesResolver: import("../components/Insight").IDimensionValuesResolver, type: ChartTypes) => Promise<import("../components/Insight").IChartConfig>;
    AREA: (metrics: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters, dimensionValuesResolver: import("../components/Insight").IDimensionValuesResolver, type: ChartTypes) => Promise<import("../components/Insight").IChartConfig>;
    RANKING: ([metric]: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters) => Promise<import("../components/Insight").IChartConfig>;
    XMR: ([metric]: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters) => Promise<import("../components/Insight").IChartConfig>;
    PIVOT: ([metric]: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters, dimensionValuesResolver: import("../components/Insight").IDimensionValuesResolver) => Promise<import("../components/Insight").IChartConfig>;
    TABLE: (metrics: import("../components/Insight").IMetric[], filters: import("../components/Insight").IFilters, dimensionValuesResolver: import("../components/Insight").IDimensionValuesResolver) => Promise<import("../components/Insight").IChartConfig>;
    FUNNEL: (metrics: import("../components/Insight").IMetric[]) => Promise<import("../components/Insight").IChartConfig>;
};
