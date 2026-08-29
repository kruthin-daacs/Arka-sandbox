import React from "react";
export interface MenuItem {
    name?: string;
    onClick?: () => void;
    disabled?: boolean;
    component?: React.ReactNode;
}
interface PopUpMenuProps {
    menuItems: MenuItem[];
    label: string | React.ReactNode;
}
export declare const PopUpMenu: React.FC<PopUpMenuProps>;
export {};
