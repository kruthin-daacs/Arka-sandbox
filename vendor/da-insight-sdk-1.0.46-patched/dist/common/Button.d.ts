import React from "react";
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    label: string | React.ReactNode;
    className?: string;
    disabled?: boolean;
}
export declare const Button: React.FC<ButtonProps>;
