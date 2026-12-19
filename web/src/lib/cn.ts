import clsx, { type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Joins class names; when two utilities set the same property, the later one wins. */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))
