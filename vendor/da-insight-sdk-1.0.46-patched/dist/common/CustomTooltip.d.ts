interface ICustomTooltipProps {
    payload: [
        {
            color: string;
            dataKey: string;
            value: number;
            payload: {
                fill: string;
                date?: string;
                time?: string;
                prevDateLabel?: string;
                segment?: string;
                state?: string;
            };
        }
    ];
    active: boolean;
}
export declare const CustomTooltip: React.FC<ICustomTooltipProps>;
export {};
