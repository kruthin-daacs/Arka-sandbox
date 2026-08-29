import { IChartConfig, IDimensionValuesResolver, IFilters, IMetric } from "../../components/Insight";
export declare const pivotChartConfigResolver: ([metric]: IMetric[], filters: IFilters, dimensionValuesResolver: IDimensionValuesResolver) => Promise<IChartConfig>;
