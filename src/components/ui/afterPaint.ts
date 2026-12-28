/**
 * Runs something once what the tap changed is on the screen. A choice shows at once, then the work it sets off (saving,
 * redrawing a few hundred recipes) follows, instead of holding the screen still first (issue #38).
 */
export const afterPaint = (then: () => void) => requestAnimationFrame(() => setTimeout(then, 0));
