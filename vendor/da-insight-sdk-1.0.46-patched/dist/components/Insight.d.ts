import { ChartTypes } from "../constants/charts.constant";
import { TimeGrain } from "../constants/date.constant";
import { MenuItem } from "../common/PopUpMenu";
export interface IMetricFilters {
    showDimensionContributionIn?: string;
    compareWith?: string[];
    showPivotIn?: {
        row: string;
        column: string;
    };
    dimensionFilters?: {
        key: string;
        value: string;
    }[];
}
export interface IFilters {
    showTableIn?: string;
    [key: string]: IMetricFilters | string;
}
export interface IOptions {
    hideTitle?: boolean;
    compact?: boolean;
    micro?: boolean;
    expanded?: boolean;
    hideCard?: boolean;
    className?: string;
    showExplanation?: boolean;
    /** Custom period comparison label rendered in place of the default "vs last month/week" chip. */
    periodLabel?: string;
    /** Overrides the "vs last month/week" text — e.g. "March" or "last week". */
    vsLabel?: string;
    /** 4-line BigNumber layout: bottom window line — e.g. "April so far · Apr 1–4". */
    currentWindowLabel?: string;
    /** Alignment of BigNumber stat content: "start" | "center" | "end". Default "center". */
    align?: "start" | "center" | "end";
}
export interface IConfig {
    dataKey?: string;
    unit?: string;
    color?: string;
    stackId?: string;
    yAxisId?: string;
}
export interface IChartConfig {
    stat?: IConfig;
    lines?: IConfig[];
    areas?: IConfig[];
    bars?: IConfig[];
    ranking?: {
        dimension: string;
    };
    pivot?: {
        rowValues: string[];
        colValues: string[];
        row: string;
        col: string;
        metric: string;
    };
    table?: {
        dimension: string;
        dimensionValues: string[];
        metrics: IMetric[];
    };
    funnel?: {
        stages: {
            label: string;
            key: string;
        }[];
    };
}
export interface IChartProps {
    data: IEntry[];
    chartsConfig: IChartConfig;
    loading?: boolean;
    filters?: IFilters | null;
    options?: IOptions;
    height?: string;
    width?: string;
    fontSize?: number;
    timeGrain?: TimeGrain;
}
export interface IEntry {
    date?: string;
    fromtime?: string;
    totime?: string;
    [key: string]: string | number;
}
export interface IDataResolverResponse {
    data: IEntry[];
    query?: string;
    interpretation?: string;
}
export interface IDataResolver {
    (payload: {
        payload: object;
        insight_type: string;
    }): Promise<IDataResolverResponse>;
}
export interface IDimensionValuesResolver {
    (dimension: string): Promise<string[]>;
}
export interface IMetric {
    metricKey: string;
    metricLabel: string;
    metricUnit?: string;
    chartType?: ChartTypes;
    yAxisId?: string;
    stackId?: string;
}
export interface IInsightProps {
    type: ChartTypes;
    title?: string;
    description?: string;
    metrics: IMetric[];
    timeGrain?: TimeGrain;
    timeRange?: number;
    filters?: IFilters;
    options?: IOptions;
    actions?: MenuItem[];
    onClick?: () => void;
    onCheck?: (...args: any) => void;
    dataResolver?: IDataResolver;
    dimensionValuesResolver?: IDimensionValuesResolver;
    data?: IEntry[];
    interpretation?: string;
}
export declare const Insight: ({ type, title, description, metrics, timeGrain: _timeGrain, timeRange: _timeRange, filters: _filters, options, actions, onClick, onCheck, dataResolver, dimensionValuesResolver, data: _dataProp, interpretation: _interpretationProp, }: IInsightProps) => import("react/jsx-runtime").JSX.Element;
