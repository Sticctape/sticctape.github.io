// Drinks that aren't on tonight's menu. The API takes one while staff have that switched on (/queue/, Bar controls) and the bar
// can make it: `in_stock` on a cocktail says that second part.
import type { Bar } from './types';

export const takesOffMenu = (bar: Bar | null) => !!bar?.open && !!bar.off_menu;
export const isEightySixed = (bar: Bar | null, slug: string) => !!bar?.eighty_six?.includes(slug);
/** Everything we can make right now. */
export const CAN_MAKE_URL = '/cocktails/?in_stock=1';
