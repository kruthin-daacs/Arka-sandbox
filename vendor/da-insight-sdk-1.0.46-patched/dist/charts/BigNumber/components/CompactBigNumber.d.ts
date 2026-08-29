import React, { ReactNode } from "react";
interface CompactBigNumberProps {
    number: string | ReactNode;
    label: string;
    numberFont?: string;
    numberAlign?: string;
    hideLabel?: boolean;
    className?: string;
}
export declare const CompactBigNumber: React.FC<CompactBigNumberProps>;
export {};
