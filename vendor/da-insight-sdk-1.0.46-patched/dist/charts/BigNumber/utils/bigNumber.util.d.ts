import { TimeGrain } from "../../../constants/date.constant";
import { IEntry } from "../../Mixed/dataResolver";
export declare const getCurrLabel: (data: IEntry[], timeGrain: TimeGrain) => string;
export declare const getPrevLabel: (data: IEntry[], timeGrain: TimeGrain) => string;
export declare const getComparisonLabel: (data: IEntry[], timeGrain: TimeGrain) => string;
