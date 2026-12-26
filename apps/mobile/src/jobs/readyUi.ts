/**
 * How long the ready screen's Copy link button reads "Copied" after the last tap. 4 s: 2 s was gone before a
 * screen reader finished saying it, and too short on slow phones.
 */
export const copiedFeedback = { ms: 4000 } as const;
