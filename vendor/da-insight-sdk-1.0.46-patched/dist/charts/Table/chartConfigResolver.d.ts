import { IChartConfig, IDimensionValuesResolver, IFilters, IMetric } from "../../components/Insight";
export declare const tableChartConfigResolver: (metrics: IMetric[], filters: IFilters, dimensionValuesResolver: IDimensionValuesResolver) => Promise<IChartConfig>;
