import React, { ReactNode } from "react";
type PopupWrapperProps = {
    trigger: ReactNode;
    children: ReactNode | ((props: {
        close: () => void;
    }) => ReactNode);
};
export declare const PopupWrapper: React.FC<PopupWrapperProps>;
export {};
