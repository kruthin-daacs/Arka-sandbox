import { ChartTypes } from "../../constants/charts.constant";
import { IChartConfig, IDimensionValuesResolver, IFilters, IMetric } from "../../components/Insight";
export declare const mixedChartConfigResolver: (metrics: IMetric[], filters: IFilters, dimensionValuesResolver: IDimensionValuesResolver, type: ChartTypes) => Promise<IChartConfig>;
