import { IDataResolver, IDataResolverResponse, IFilters, IMetric } from "../../components/Insight";
import { TimeGrain } from "../../constants/date.constant";
export declare const getApiCalls: (metrics: IMetric[], timeGrain: TimeGrain, timeRange: number, filters: IFilters | null, dataResolver: IDataResolver) => Promise<IDataResolverResponse>[];
export declare const transformResponses: (responses: IDataResolverResponse[], metrics: IMetric[], timeGrain: TimeGrain, index?: string, sortKey?: string) => IDataResolverResponse;
export declare const funnelDataResolver: (metrics: IMetric[], timeGrain: TimeGrain, timeRange: number, filters: IFilters, dataResolver: IDataResolver) => Promise<IDataResolverResponse>;
