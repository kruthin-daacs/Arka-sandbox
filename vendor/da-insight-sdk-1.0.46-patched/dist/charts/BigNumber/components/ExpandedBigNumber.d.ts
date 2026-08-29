import React from "react";
import { IEntry } from "../../../components/Insight";
import { TimeGrain } from "../../../constants/date.constant";
export type ExpandedBigNumberProps = {
    data: IEntry[];
    value: number;
    prevValue: number;
    change: number;
    changeType: string;
    timeGrain: TimeGrain;
};
export declare const ExpandedBigNumber: React.FC<ExpandedBigNumberProps>;
