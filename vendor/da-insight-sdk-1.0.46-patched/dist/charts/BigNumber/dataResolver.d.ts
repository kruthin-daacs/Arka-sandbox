import { IDataResolver, IDataResolverResponse, IFilters, IMetric } from "../../components/Insight";
import { TimeGrain } from "../../constants/date.constant";
export declare const transformResponses: (response: IDataResolverResponse, metric: IMetric, timeGrain: TimeGrain, index?: string, sortKey?: string) => IDataResolverResponse;
export declare const bigNumberDataResolver: ([metric]: IMetric[], timeGrain: TimeGrain, timeRange: number, filters: IFilters, dataResolver: IDataResolver) => Promise<IDataResolverResponse>;
