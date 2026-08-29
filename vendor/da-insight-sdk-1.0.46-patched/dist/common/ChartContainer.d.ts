import { MenuItem } from "./PopUpMenu";
interface IChartContainerProps {
    title: string;
    description?: string;
    className?: string;
    actions?: MenuItem[];
    onClick?: () => void;
    onCheck?: (...args: any) => void;
    children: React.ReactNode;
}
export declare const ChartContainer: ({ title, description, className, actions, onClick, onCheck, children, }: IChartContainerProps) => import("react/jsx-runtime").JSX.Element;
export {};
