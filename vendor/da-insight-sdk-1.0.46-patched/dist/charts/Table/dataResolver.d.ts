import { IDataResolver, IDataResolverResponse, IFilters, IMetric } from "../../components/Insight";
import { TimeGrain } from "../../constants/date.constant";
export declare const tableDataResolver: (metrics: IMetric[], timeGrain: TimeGrain, timeRange: number, filters: IFilters, dataResolver: IDataResolver) => Promise<IDataResolverResponse>;
